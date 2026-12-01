//! Crash detective (MARKETPLACE_PLAN.md §13 #2): match known failure patterns in the tail of `logs/latest.log`
//! against installed items. Pure; the route reads the last 256 KB through Wings `files/contents`.

use serde::Serialize;
use utoipa::ToSchema;

use super::manifest::Item;

pub const TAIL_BYTES: usize = 256 * 1024;
pub const MAX_FINDINGS: usize = 30;

#[derive(Clone, Debug, Serialize, ToSchema, PartialEq)]
pub struct Finding {
    /// `java_too_old` | `plugin_load_failed` | `missing_dependency` | `mod_conflict` | `missing_class`.
    pub kind: String,
    pub text: String,
    pub path: Option<String>,
    pub project_id: Option<String>,
    /// For `missing_dependency`: names the log says are missing (e.g. `Vault`), so the app can offer to find them.
    pub missing: Vec<String>,
}

/// Java major version for a class file version (`class file version 65.0` → 21).
fn java_for_class(v: u32) -> Option<u32> {
    (v >= 45).then(|| v - 44)
}

fn file_name(p: &str) -> &str {
    p.rsplit('/').next().unwrap_or(p)
}

/// A `plugins/…jar` or `mods/…jar` path mentioned in a line.
fn jar_in(line: &str) -> Option<String> {
    for dir in ["plugins/", "mods/"] {
        if let Some(i) = line.find(dir) {
            let rest = &line[i..];
            if let Some(end) = rest.find(".jar") {
                let p = &rest[..end + 4];
                if !p.contains(['\'', '"', ' ']) {
                    return Some(p.to_string());
                }
            }
        }
    }
    None
}

/// The installed item a line is about: by path/file name first, then by project id or a project-like word.
fn match_item<'a>(line: &str, items: &'a [Item]) -> Option<&'a Item> {
    let lower = line.to_ascii_lowercase();
    if let Some(j) = jar_in(line) {
        let name = file_name(&j).to_ascii_lowercase();
        if let Some(i) = items.iter().find(|i| file_name(&i.path).to_ascii_lowercase() == name) {
            return Some(i);
        }
    }
    items.iter().find(|i| {
        let stem = file_name(&i.path).trim_end_matches(".jar").to_ascii_lowercase();
        let base: String = stem.split(['-', '_', '+']).next().unwrap_or("").to_string();
        (base.len() >= 4 && lower.contains(&base)) || (i.project_id.len() >= 4 && lower.contains(&i.project_id.to_ascii_lowercase()))
    })
}

/// A plugin or mod name from a log line: letters, digits, space and `_ - . +`, 2 to 64 characters.
fn clean_name(s: &str) -> Option<String> {
    let n = s.trim().trim_matches(|c: char| matches!(c, '\'' | '"' | '`' | '[' | ']' | ',' | '.' | ';' | ':' | '!')).trim();
    let ok = (2..=64).contains(&n.chars().count()) && n.chars().all(|c| c.is_alphanumeric() || matches!(c, ' ' | '_' | '-' | '.' | '+'));
    ok.then(|| n.to_string())
}

/// Names a log line says are missing:
/// Paper `Unknown/missing dependency plugins: [Vault, ProtocolLib]. Please download ...`,
/// Bukkit `Unknown dependency Vault. Please download and install Vault to run this plugin.`,
/// Fabric Loader `... requires any version of fabric-api, which is missing!` (or `... or later of mod Y (y), which ...`).
fn missing_names(line: &str) -> Vec<String> {
    let mut raw: Vec<String> = vec![];
    if let Some(i) = line.find("dependency plugins:") {
        let rest = &line[i + "dependency plugins:".len()..];
        if let (Some(a), Some(b)) = (rest.find('['), rest.find(']')) {
            if a < b {
                raw.extend(rest[a + 1..b].split(',').map(str::to_string));
            }
        }
    } else if let Some(i) = line.find("Unknown dependency ") {
        let rest = &line[i + "Unknown dependency ".len()..];
        raw.push(rest.split(". Please").next().unwrap_or(rest).split_whitespace().next().unwrap_or("").to_string());
    } else if let Some(i) = line.find(", which is missing") {
        let head = &line[..i];
        if let Some(j) = head.rfind(" of ") {
            let name = head[j + 4..].trim();
            let name = name.strip_prefix("mod ").unwrap_or(name);
            raw.push(name.split(" (").next().unwrap_or(name).to_string());
        }
    }
    let mut out: Vec<String> = vec![];
    for n in raw.iter().filter_map(|n| clean_name(n)) {
        if !out.iter().any(|o| o.eq_ignore_ascii_case(&n)) {
            out.push(n);
        }
    }
    out
}

fn push(out: &mut Vec<Finding>, kind: &str, text: String, item: Option<&Item>, path: Option<String>) {
    push_with(out, kind, text, item, path, vec![]);
}

fn push_with(out: &mut Vec<Finding>, kind: &str, text: String, item: Option<&Item>, path: Option<String>, missing: Vec<String>) {
    let path = item.map(|i| i.path.clone()).or(path);
    if let Some(f) = out.iter_mut().find(|f| f.kind == kind && f.path == path && (path.is_some() || f.text == text)) {
        // the same finding seen again (a plugin lists several missing names on separate lines): keep every name
        for m in missing {
            if !f.missing.iter().any(|x| x.eq_ignore_ascii_case(&m)) {
                f.missing.push(m);
            }
        }
        return;
    }
    if out.len() < MAX_FINDINGS {
        out.push(Finding { kind: kind.into(), text, project_id: item.map(|i| i.project_id.clone()), path, missing });
    }
}

pub fn analyze(log: &str, items: &[Item], java: Option<i64>) -> Vec<Finding> {
    let mut out = vec![];
    let lines: Vec<&str> = log.lines().collect();
    for (n, line) in lines.iter().enumerate() {
        // the jar is often named on a nearby line
        let ctx = lines[n.saturating_sub(3)..(n + 4).min(lines.len())].join("\n");
        if line.contains("UnsupportedClassVersionError") {
            let need = line
                .split("class file version ")
                .nth(1)
                .and_then(|r| r.split(|c: char| !c.is_ascii_digit()).next())
                .and_then(|v| v.parse::<u32>().ok())
                .and_then(java_for_class);
            let item = match_item(&ctx, items);
            let what = item.map(|i| file_name(&i.path).to_string()).or_else(|| jar_in(&ctx).map(|j| file_name(&j).to_string())).unwrap_or_else(|| "A plugin or mod".into());
            let text = match (need, java) {
                (Some(need), Some(j)) => format!("{what} needs Java {need}; this server runs Java {j}."),
                (Some(need), None) => format!("{what} needs Java {need}, newer than the server's Java."),
                _ => format!("{what} was built for a newer Java than the server runs."),
            };
            push(&mut out, "java_too_old", text, item, jar_in(&ctx));
        } else if line.contains("Could not load '") && (line.contains("plugins/") || line.contains("plugins\\")) {
            let item = match_item(line, items);
            let p = jar_in(line);
            let name = p.as_deref().map(file_name).unwrap_or("a plugin").to_string();
            push(&mut out, "plugin_load_failed", format!("{name} failed to load: {}", line.trim().chars().take(300).collect::<String>()), item, p);
        } else if line.contains("Unknown dependency") || line.contains("Unknown/missing dependency") || (line.contains(" requires ") && (line.contains("which is missing") || line.contains("version"))) {
            let item = match_item(line, items);
            push_with(&mut out, "missing_dependency", format!("A dependency is missing: {}", line.trim().chars().take(300).collect::<String>()), item, jar_in(line), missing_names(line));
        } else if line.contains("Mixin apply failed") || line.contains("Incompatible mod set") || line.contains("Mixin apply for mod") {
            let item = match_item(line, items);
            push(&mut out, "mod_conflict", format!("Mods conflict: {}", line.trim().chars().take(300).collect::<String>()), item, None);
        } else if line.contains("NoClassDefFoundError") {
            let item = match_item(&ctx, items);
            push(&mut out, "missing_class", format!("A class is missing (often a missing or wrong-version dependency): {}", line.trim().chars().take(300).collect::<String>()), item, None);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(path: &str, project: &str) -> Item {
        Item {
            category: "plugin".into(),
            provider: "modrinth".into(),
            project_id: project.into(),
            version_id: "v".into(),
            version_number: "1".into(),
            path: path.into(),
            sha512: None,
            sha1: None,
            size: 1,
            origin: "marketplace".into(),
            pinned: false,
            installed_at: String::new(),
            job_id: None,
            required_by: vec![],
        }
    }

    #[test]
    fn missing_names_from_each_loader() {
        assert_eq!(missing_names("Unknown/missing dependency plugins: [Vault, ProtocolLib]. Please download and install these plugins to run 'X'."), ["Vault", "ProtocolLib"]);
        assert_eq!(missing_names("[Server] Unknown dependency PlaceholderAPI. Please download and install PlaceholderAPI to run this plugin."), ["PlaceholderAPI"]);
        assert_eq!(missing_names("Mod 'Sodium' (sodium) 0.5.0 requires any version of fabric-api, which is missing!"), ["fabric-api"]);
        assert_eq!(missing_names("Mod 'X' (x) 1.0 requires version 0.5.0 or later of mod Fabric API (fabric-api), which is missing!"), ["Fabric API"]);
        assert!(missing_names("Unknown dependency ../../etc/passwd<script>. Please").is_empty());
        assert!(missing_names("something else entirely").is_empty());
    }

    #[test]
    fn known_patterns() {
        let items = vec![item("plugins/EssentialsX-2.21.0.jar", "hXiIvTyT"), item("mods/sodium-0.6.jar", "AANobbMI")];
        let log = "[12:00:00 ERROR]: Could not load 'plugins/EssentialsX-2.21.0.jar' in folder 'plugins'\n\
                   java.lang.UnsupportedClassVersionError: x has been compiled by a more recent version of the Java Runtime (class file version 65.0)\n\
                   \tat plugins/EssentialsX-2.21.0.jar\n\
                   Unknown/missing dependency plugins: [Vault]. Please download and install these plugins to run 'Essentials'.\n\
                   Mixin apply failed sodium.mixins.json:core.MixinX\n\
                   java.lang.NoClassDefFoundError: net/milkbowl/vault/economy/Economy\n";
        let f = analyze(log, &items, Some(17));
        let kinds: Vec<&str> = f.iter().map(|f| f.kind.as_str()).collect();
        assert!(kinds.contains(&"plugin_load_failed"));
        assert!(kinds.contains(&"missing_dependency"));
        let md = f.iter().find(|f| f.kind == "missing_dependency").unwrap();
        assert_eq!(md.missing, vec!["Vault".to_string()]);
        assert!(kinds.contains(&"mod_conflict"));
        assert!(kinds.contains(&"missing_class"));
        let j = f.iter().find(|f| f.kind == "java_too_old").unwrap();
        assert!(j.text.contains("Java 21") && j.text.contains("Java 17"), "{}", j.text);
        assert_eq!(j.path.as_deref(), Some("plugins/EssentialsX-2.21.0.jar"));
        let m = f.iter().find(|f| f.kind == "mod_conflict").unwrap();
        assert_eq!(m.project_id.as_deref(), Some("AANobbMI"));
        assert!(analyze("Done (3.2s)! For help, type \"help\"", &items, None).is_empty());
    }
}

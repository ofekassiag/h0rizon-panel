//! Who may see, edit, submit and moderate presets (owner decision D-M3: every signed-in user may create and submit;
//! only moderator approval puts a preset on the public list). Pure, so every gate is unit-tested.
//!
//! - **status** `draft → pending → published | rejected`, `removed` (by a moderator); an owner's delete sets
//!   `deleted_at` (hidden from everyone, installs keep working: instances carry their own copy of what was applied).
//! - **visibility** `private` (owner + admins), `unlisted` (anyone signed in with the link, while not rejected or
//!   removed), `public` (on the list once `published`; until then it behaves like `unlisted` for nobody: private).
//! - New versions of a published preset publish at once for verified publishers, otherwise they wait in the queue.

pub const MAX_PRESETS: i64 = 10;
pub const MAX_PENDING: i64 = 5;
pub const STATUSES: &[&str] = &["draft", "pending", "published", "rejected", "removed"];
pub const VISIBILITIES: &[&str] = &["private", "unlisted", "public"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Viewer {
    pub uuid: uuid::Uuid,
    /// Holds the admin `settings.read` permission (moderators).
    pub moderator: bool,
}

/// The fields of a preset the gates look at.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Gate<'a> {
    pub owner: uuid::Uuid,
    pub status: &'a str,
    pub visibility: &'a str,
    pub deleted: bool,
    /// The publisher is suspended (v0.9; always false before).
    pub suspended: bool,
}

impl Gate<'_> {
    pub fn mine(&self, v: &Viewer) -> bool {
        self.owner == v.uuid
    }

    /// On the public list and in search.
    pub fn listed(&self) -> bool {
        !self.deleted && !self.suspended && self.status == "published" && self.visibility == "public"
    }

    pub fn can_view(&self, v: &Viewer) -> bool {
        if v.moderator {
            return true;
        }
        if self.deleted {
            return false;
        }
        if self.mine(v) {
            return true;
        }
        if self.suspended {
            return false;
        }
        match self.visibility {
            "public" => self.status == "published",
            "unlisted" => matches!(self.status, "draft" | "pending" | "published"),
            _ => false,
        }
    }

    pub fn can_edit(&self, v: &Viewer) -> bool {
        self.mine(v) && !self.deleted && self.status != "removed"
    }

    /// Submit for review: drafts and rejected presets of a publisher that isn't suspended.
    pub fn can_submit(&self, v: &Viewer) -> Result<(), String> {
        if !self.can_edit(v) {
            return Err("only the owner can submit this preset".into());
        }
        if self.suspended {
            return Err("your publisher account is suspended".into());
        }
        match self.status {
            "draft" | "rejected" => Ok(()),
            "pending" => Err("this preset is already waiting for review".into()),
            "published" => Err("this preset is already published; new versions go through the queue on their own".into()),
            _ => Err("this preset can't be submitted".into()),
        }
    }

    /// Status of a new version.
    pub fn new_version_status(&self, verified_publisher: bool) -> &'static str {
        match self.status {
            "published" if verified_publisher => "published",
            "published" | "pending" => "pending",
            _ => "draft",
        }
    }

    /// Versions with this status are shown to (and installable by) this viewer.
    pub fn version_visible(&self, v: &Viewer, version_status: &str) -> bool {
        if self.mine(v) || v.moderator {
            return true;
        }
        match version_status {
            "published" => true,
            // an unlisted preset that was never submitted is shared as it is
            "draft" => self.visibility == "unlisted" && self.status != "published",
            _ => false,
        }
    }
}

/// Creation limits per user (moderators are exempt).
pub fn create_gate(v: &Viewer, owned: i64) -> Result<(), String> {
    if !v.moderator && owned >= MAX_PRESETS {
        return Err(format!("you can have at most {MAX_PRESETS} presets; delete one first"));
    }
    Ok(())
}

pub fn submit_limit(v: &Viewer, pending: i64) -> Result<(), String> {
    if !v.moderator && pending >= MAX_PENDING {
        return Err(format!("at most {MAX_PENDING} submissions can wait for review at once"));
    }
    Ok(())
}

/// Moderation transitions: `(new preset status, version statuses that change: from → to)`.
pub fn moderate(action: &str, status: &str) -> Result<(&'static str, &'static str, &'static str), String> {
    match (action, status) {
        ("approve", "pending" | "published" | "rejected") => Ok(("published", "pending", "published")),
        ("reject", "pending") => Ok(("rejected", "pending", "rejected")),
        // a published preset with a pending version: only the version is rejected
        ("reject", "published") => Ok(("published", "pending", "rejected")),
        ("remove", _) => Ok(("removed", "pending", "rejected")),
        (a, s) => Err(format!("can't {a} a preset that is {s}")),
    }
}

/// `^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$` from a name (empty when nothing usable is left).
pub fn slugify(name: &str) -> String {
    let mut out = String::new();
    let mut dash = false;
    for c in name.chars() {
        let c = c.to_ascii_lowercase();
        if c.is_ascii_alphanumeric() {
            out.push(c);
            dash = false;
        } else if !dash && !out.is_empty() {
            out.push('-');
            dash = true;
        }
        if out.len() >= 56 {
            break;
        }
    }
    let s = out.trim_matches('-').to_string();
    if s.len() >= 3 { s } else { String::new() }
}

pub fn valid_slug(s: &str) -> bool {
    let b = s.as_bytes();
    (3..=64).contains(&b.len())
        && b[0].is_ascii_alphanumeric()
        && b[b.len() - 1].is_ascii_alphanumeric()
        && b.iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

#[cfg(test)]
mod tests {
    use super::*;

    const OWNER: uuid::Uuid = uuid::Uuid::from_u128(1);
    const OTHER: uuid::Uuid = uuid::Uuid::from_u128(2);

    fn gate<'a>(status: &'a str, visibility: &'a str) -> Gate<'a> {
        Gate { owner: OWNER, status, visibility, deleted: false, suspended: false }
    }

    #[test]
    fn permission_gates() {
        let owner = Viewer { uuid: OWNER, moderator: false };
        let other = Viewer { uuid: OTHER, moderator: false };
        let modr = Viewer { uuid: OTHER, moderator: true };
        // private: owner + moderators only
        let g = gate("draft", "private");
        assert!(g.can_view(&owner) && g.can_view(&modr) && !g.can_view(&other));
        // public needs approval before anyone else sees it
        assert!(!gate("draft", "public").can_view(&other));
        assert!(!gate("pending", "public").can_view(&other));
        assert!(gate("published", "public").can_view(&other));
        assert!(gate("published", "public").listed());
        assert!(!gate("pending", "public").listed());
        assert!(!gate("published", "unlisted").listed());
        // unlisted: by link, unless rejected or removed
        assert!(gate("draft", "unlisted").can_view(&other));
        assert!(!gate("rejected", "unlisted").can_view(&other));
        assert!(!gate("removed", "public").can_view(&other));
        // deleted and suspended
        let mut g = gate("published", "public");
        g.suspended = true;
        assert!(!g.can_view(&other) && !g.listed() && g.can_view(&owner));
        assert!(g.can_submit(&owner).is_err());
        let mut g = gate("published", "public");
        g.deleted = true;
        assert!(!g.can_view(&owner) && g.can_view(&modr) && !g.can_edit(&owner));
        // edit + submit: owner only
        assert!(gate("draft", "public").can_edit(&owner));
        assert!(!gate("draft", "public").can_edit(&other));
        assert!(!gate("draft", "public").can_edit(&modr), "moderators moderate, they don't edit");
        assert!(gate("draft", "public").can_submit(&owner).is_ok());
        assert!(gate("rejected", "public").can_submit(&owner).is_ok());
        assert!(gate("pending", "public").can_submit(&owner).is_err());
        assert!(gate("draft", "public").can_submit(&other).is_err());
        // new versions: verified publishers skip the queue only on published presets
        assert_eq!(gate("published", "public").new_version_status(true), "published");
        assert_eq!(gate("published", "public").new_version_status(false), "pending");
        assert_eq!(gate("draft", "public").new_version_status(true), "draft");
        // version visibility
        let g = gate("published", "public");
        assert!(g.version_visible(&other, "published") && !g.version_visible(&other, "pending") && g.version_visible(&owner, "pending"));
        assert!(gate("draft", "unlisted").version_visible(&other, "draft"));
        // limits
        assert!(create_gate(&owner, MAX_PRESETS).is_err());
        assert!(create_gate(&modr, MAX_PRESETS).is_ok());
        assert!(submit_limit(&owner, MAX_PENDING).is_err());
        assert!(submit_limit(&owner, MAX_PENDING - 1).is_ok());
    }

    #[test]
    fn moderation_and_slugs() {
        assert_eq!(moderate("approve", "pending").unwrap().0, "published");
        assert_eq!(moderate("reject", "pending").unwrap().0, "rejected");
        assert_eq!(moderate("reject", "published").unwrap(), ("published", "pending", "rejected"));
        assert!(moderate("reject", "draft").is_err());
        assert_eq!(moderate("remove", "published").unwrap().0, "removed");
        assert!(moderate("delete", "published").is_err());
        assert_eq!(slugify("Survival+ (Paper) 1.21!"), "survival-paper-1-21");
        assert_eq!(slugify("éé"), "");
        assert!(valid_slug("survival-plus") && !valid_slug("-x-") && !valid_slug("ab") && !valid_slug("A-b-c"));
    }
}

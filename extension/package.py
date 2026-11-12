#!/usr/bin/env python3
"""Pack extension/com_ofekassiag_h0rizon into a Calagopus .c7s.zip (no compilation).

Layout mirrors what `panel-rs extensions export` writes and `shared/src/extensions/distr.rs::validate`
checks @ release-1.2.9: Metadata.toml, backend/{Cargo.toml,src/}, frontend/{package.json,src/index.ts},
optional migrations/<ts>_<name>/{up,down}.sql, with explicit directory entries.
Usage: python3 extension/package.py  ->  extension/dist/com_ofekassiag_h0rizon.c7s.zip
"""
import os, re, sys, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "com_ofekassiag_h0rizon")
OUT = os.path.join(HERE, "dist", "com_ofekassiag_h0rizon.c7s.zip")

def check():
    meta = open(os.path.join(SRC, "Metadata.toml")).read()
    name = re.search(r'^package_name\s*=\s*"([^"]+)"', meta, re.M).group(1)
    tld, author, ident = name.split(".")
    assert re.fullmatch(r"[a-z]{2,6}", tld) and re.fullmatch(r"[a-z0-9-]{3,30}", author) and re.fullmatch(r"[a-z0-9-]{4,30}", ident), name
    cargo = open(os.path.join(SRC, "Cargo.toml")).read()
    assert re.search(r'^name\s*=\s*"%s"' % name.replace(".", "_"), cargo, re.M), "Cargo name must be the underscored package name"
    assert "pub struct ExtensionStruct" in open(os.path.join(SRC, "src", "lib.rs")).read()
    assert "export default " in open(os.path.join(SRC, "frontend", "src", "index.ts")).read()
    for d in sorted(os.listdir(os.path.join(SRC, "migrations"))):
        p = os.path.join(SRC, "migrations", d)
        assert os.path.isfile(os.path.join(p, "up.sql")) and os.path.isfile(os.path.join(p, "down.sql")), d

def add_tree(z, src_dir, prefix):
    z.writestr(zipfile.ZipInfo(prefix), "")  # directory entry
    for root, dirs, files in os.walk(src_dir):
        dirs[:] = sorted(d for d in dirs if d not in ("target", "node_modules", "dist"))
        rel = os.path.relpath(root, src_dir)
        base = prefix if rel == "." else f"{prefix}{rel.replace(os.sep, '/')}/"
        if rel != ".":
            z.writestr(zipfile.ZipInfo(base), "")
        for f in sorted(files):
            z.write(os.path.join(root, f), base + f)

def main():
    check()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(os.path.join(SRC, "Metadata.toml"), "Metadata.toml")
        z.writestr(zipfile.ZipInfo("backend/"), "")
        z.write(os.path.join(SRC, "Cargo.toml"), "backend/Cargo.toml")
        add_tree(z, os.path.join(SRC, "src"), "backend/src/")
        add_tree(z, os.path.join(SRC, "frontend"), "frontend/")
        if any(os.scandir(os.path.join(SRC, "migrations"))):
            add_tree(z, os.path.join(SRC, "migrations"), "migrations/")
        z.comment = b"packed by h0rizon-panel/extension/package.py (layout of calagopus@1.2.9 export)"
    print(OUT)

if __name__ == "__main__":
    sys.exit(main())

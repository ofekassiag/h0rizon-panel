#!/usr/bin/env python3
"""Builds egg-h0rizon-minecraft.json (Calagopus `ExportedNestEgg`, shared/src/models/nest_egg.rs @ release-1.2.9)
from install.sh. The owner imports the JSON in the classic admin: Nests -> (a nest) -> Eggs -> Import."""
import json
import pathlib

HERE = pathlib.Path(__file__).parent
egg = {
    "name": "H0rizon Minecraft (multi-instance)",
    "description": (
        "Several Minecraft installations in one server (instances/<name>), one running at a time. "
        "Managed from H0rizon -> Instances. Never reinstall with 'delete all files': that wipes every instance."
    ),
    "author": "H0rizon",
    "config": {
        "files": {},
        "startup": {"done": [")! For help, type "], "strip_ansi": True},
        "stop": {"type": "command", "value": "stop"},
    },
    "scripts": {
        "installation": {
            "container": "ghcr.io/ptero-eggs/installers:alpine",
            "entrypoint": "ash",
            "content": (HERE / "install.sh").read_text(),
        }
    },
    # the launcher reads .h0/active itself; no {{variables}} so nothing depends on the 5 s variable sync
    "startup_commands": {"Default": "sh .h0/boot.sh"},
    "force_outgoing_ip": False,
    "separate_port": False,
    "features": ["eula"],
    # arm64 + amd64 for all five [Verified 2026-11-11: registry manifests]
    "docker_images": {
        "Java 25": "ghcr.io/ptero-eggs/yolks:java_25",
        "Java 21": "ghcr.io/ptero-eggs/yolks:java_21",
        "Java 17": "ghcr.io/ptero-eggs/yolks:java_17",
        "Java 11": "ghcr.io/ptero-eggs/yolks:java_11",
        "Java 8": "ghcr.io/ptero-eggs/yolks:java_8",
    },
    "file_denylist": [],
    "variables": [],
}
out = HERE / "egg-h0rizon-minecraft.json"
out.write_text(json.dumps(egg, indent=2) + "\n")
print(f"wrote {out}")

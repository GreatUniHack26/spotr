from pathlib import Path
from typing import Any

from hatchling.builders.hooks.plugin.interface import BuildHookInterface


class CustomBuildHook(BuildHookInterface):
    def initialize(self, version: str, build_data: dict[str, Any]) -> None:
        root = Path(self.root)
        resource = "spotr/event-v1.schema.json"
        if (root / "src" / resource).is_file():
            return
        schema = root.parents[1] / "database" / "contracts" / "event-v1.schema.json"
        build_data["force_include"][str(schema)] = f"src/{resource}" if self.target_name == "sdist" else resource

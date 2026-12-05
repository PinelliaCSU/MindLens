"""Stage or deploy the dedicated MindLens ModelScope Studio from this checkout."""

import argparse
import json
import logging
import shutil
import subprocess
import sys
import uuid
from pathlib import Path

import requests
from dotenv import dotenv_values
from modelscope_hub import HubApi

ROOT = Path(__file__).resolve().parents[2]
PLATFORM = Path(__file__).resolve().parent
LINK = ROOT / ".local" / "modelscope-project.json"
ENDPOINT = "https://modelscope.cn"
HARDWARE = "platform/2v-cpu-8g-mem"
logging.disable(logging.CRITICAL)


def stage_release():
    command = ["node", str(ROOT / "scripts/stage-release.mjs")]
    dest = Path(subprocess.check_output(command, cwd=ROOT, text=True).strip())
    if dest.parent.resolve() != (ROOT / ".local").resolve():
        raise RuntimeError("Unexpected stage directory")
    (dest / "vercel.json").unlink()
    (dest / ".vercelignore").unlink()
    config = dest / "next.config.ts"
    original = config.read_text(encoding="utf-8")
    marker = "const config: NextConfig = {"
    if original.count(marker) != 1:
        raise RuntimeError("Review the standalone build configuration")
    config.write_text(original.replace(marker, marker + "\n  output: 'standalone',"), encoding="utf-8")
    shutil.copyfile(PLATFORM / "Dockerfile", dest / "Dockerfile")
    shutil.copyfile(PLATFORM / "card.md", dest / "README.md")
    return dest


def current_hardware():
    reply = requests.get(ENDPOINT + "/openapi/v1/studios/hardware", params={"sdk_type": "docker"}, timeout=20)
    reply.raise_for_status()
    choices = reply.json()["data"]["hardware"]
    if not any(x.get("name") == HARDWARE and x.get("resource_type") == "free" and "docker" in x["supported_sdk_types"] for x in choices):
        raise RuntimeError("Free Docker resource not available")


def run(action):
    if action == "stage":
        print(stage_release())
        return
    token = dotenv_values(ROOT / ".env.modelscope.local").get("MODELSCOPE_API_TOKEN")
    if not token:
        raise RuntimeError("Missing MODELSCOPE_API_TOKEN")
    api = HubApi(endpoint=ENDPOINT, token=token)
    owner = api.whoami().username
    if not owner:
        raise RuntimeError("Account identity unavailable")
    if not LINK.exists():
        if action != "deploy":
            raise RuntimeError("No linked MindLens Studio")
        current_hardware()
        repo = f"{owner}/mindlens-coderunzh-{uuid.uuid4().hex[:6]}"
        api.create_repo(repo, "studio", visibility="public", sdk_type="docker", hardware=HARDWARE,
                        chinese_name="见异 MindLens", description="用真实知乎材料比较观点，在不同处境下核对依据。")
        LINK.parent.mkdir(exist_ok=True)
        LINK.write_text(json.dumps({"repo": repo}), encoding="utf-8")
        print("Created free Docker Studio:", ENDPOINT + "/studios/" + repo, flush=True)
    repo = json.loads(LINK.read_text(encoding="utf-8"))["repo"]
    if not repo.startswith(owner + "/mindlens-coderunzh-"):
        raise RuntimeError("Linked Studio is not owned by this account")
    metadata = api.openapi.get_studio(*repo.split("/", 1))
    if metadata.get("hardware") != HARDWARE or metadata.get("sdk_type") != "docker":
        raise RuntimeError("Studio hardware or SDK does not match approved free configuration")
    if action == "status":
        print(json.dumps({k: metadata.get(k) for k in ("status", "hardware", "host", "visibility")}, ensure_ascii=False))
        return
    current_hardware()
    stage = stage_release()
    keys = api.list_secrets(repo)
    if not any((item.get("name") or item.get("key")) == "ZHIHU_ACCESS_SECRET" for item in keys):
        zhihu = dotenv_values(ROOT / ".env").get("ZHIHU_ACCESS_SECRET")
        if not zhihu:
            raise RuntimeError("Missing project search credential")
        api.add_secret(repo, "ZHIHU_ACCESS_SECRET", zhihu)
    print("Production secret configured; uploading staged application.", flush=True)
    api.upload_folder(repo, "studio", stage, commit_message="发布见异观点工作台", use_cache=False, disable_tqdm=True)
    api.deploy_repo(repo)
    print("Build requested:", ENDPOINT + "/studios/" + repo, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("stage", "deploy", "status"))
    try:
        run(parser.parse_args().action)
    except Exception as error:
        # Never print SDK bodies, request headers, signed upload URLs or credentials.
        status = getattr(getattr(error, "response", None), "status_code", None)
        detail = str(error) if type(error) is RuntimeError else type(error).__name__
        print("ModelScope operation stopped:", detail, "HTTP", status, file=sys.stderr)
        sys.exit(1)

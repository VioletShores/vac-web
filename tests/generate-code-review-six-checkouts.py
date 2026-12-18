"""Build an explicitly synthetic successor wire fixture.

The original PG-produced fixture is preserved unchanged. This successor tests
the new consumer shape and exact Python canonical bytes only: extra Actions
checkout records are synthetic and do not establish CI, owner authority or a
new end-to-end PG result. Regenerate the real preview from Athena's composed
test_ordinary_code_review_pg.py before release.
"""
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
source = HERE / "fixtures/ordinary-code-review-v2.json"
out = HERE / "fixtures/ordinary-code-review-six-checkouts-v2.json"
v = json.loads(source.read_text())
def wire(value, ascii=True):
    return json.dumps(value, sort_keys=True, ensure_ascii=ascii, separators=(",", ":"), allow_nan=False)
def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()

p, d = v["proposal"], v["disclosure"]
i, metric = p["input"], p["input"]["metric"]
req = i["primary_metric"]["ci_tests"]
req["workflow_blob"] = metric["workflow_blob"] = "7462cae90f64233b0449caaec969eba856335657"
metric["contract_sha256"] = digest(wire(req))
metric["checkouts"] = {}
for name, job_id in metric["required_jobs"].items():
    if name in metric["jobs"]:
        job = metric["jobs"][name]
        record = {key: job[key] for key in ("job_id", "checkout_sha", "checkout_tree_sha", "log_sha256")}
    else:
        sha = metric["jobs"]["pytest"]["checkout_sha"]
        log = "2026-12-18T00:00:00.1Z [command]/usr/bin/git log -1 --format=%H\n2026-12-18T00:00:00.2Z " + sha + "\n"
        record = {"job_id": job_id, "checkout_sha": sha, "checkout_tree_sha": i["work_tree_sha"],
                  "log_sha256": digest(log)}
    metric["checkouts"][name] = {"name": name, **record}
input_sha = digest(wire(i))
prompt = json.loads(d["prompt"])
prompt["input"] = i
prompt["input_sha256"] = input_sha
prompt["response_schema"]["properties"]["input_sha256"]["const"] = input_sha
d["input"] = i
d["prompt"] = wire(prompt, False)
p["prompt_sha256"] = digest(d["prompt"])
p["system_sha256"] = digest(d["system"])
v["proposal_json"] = wire(p)
v["nonce"] = v["proposal_sha256"] = digest(v["proposal_json"])
out.write_text(json.dumps(v, ensure_ascii=False, indent=2) + "\n")
print(out.name, v["nonce"])

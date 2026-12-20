/**
 * Finding Python with PyTorch for the training step (openspec siec-wartosci, task 7.4).
 *
 * Looked for, in order: the `VTES_PYTHON` environment variable, then `python`, `py -3`, `python3`
 * on the PATH. A candidate counts only if it can `import torch`. The answer says which device training
 * will use, and when nothing is found it says what to install in plain words, so the run can stop
 * BEFORE training with the self-play data kept.
 */

import { spawnSync } from "node:child_process";

export interface PythonFound {
  ok: true;
  /** The command, and its leading arguments (`py -3`). */
  command: string;
  args: string[];
  torch: string;
  device: string;
}
export interface PythonMissing {
  ok: false;
  /** Plain words: what is missing and what to install. */
  problem: string;
}

const PROBE = "import torch,sys;print(torch.__version__);print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU')";

export const SETUP_HELP =
  "Training needs Python 3.10 or newer with PyTorch. Install Python from https://www.python.org/downloads/ " +
  "(tick \"Add python.exe to PATH\"), then PyTorch from https://pytorch.org/get-started/locally/ " +
  "(pick your CUDA version for an NVIDIA graphics card, or the CPU build). If Python is already installed " +
  "somewhere unusual, set the VTES_PYTHON environment variable to its python.exe. See docs/ml-training.md.";

/** Which Python commands to try. A function so a test can hand in its own. */
export function candidates(env: NodeJS.ProcessEnv = process.env): Array<{ command: string; args: string[] }> {
  const out: Array<{ command: string; args: string[] }> = [];
  if (env.VTES_PYTHON) out.push({ command: env.VTES_PYTHON, args: [] });
  out.push({ command: "python", args: [] }, { command: "py", args: ["-3"] }, { command: "python3", args: [] });
  return out;
}

export function findPython(list = candidates()): PythonFound | PythonMissing {
  const notes: string[] = [];
  for (const c of list) {
    const r = spawnSync(c.command, [...c.args, "-c", PROBE], { encoding: "utf-8", timeout: 60_000 });
    if (r.error || r.status === null) {
      notes.push(`${[c.command, ...c.args].join(" ")}: not found`);
      continue;
    }
    if (r.status !== 0) {
      notes.push(`${[c.command, ...c.args].join(" ")}: Python is there but PyTorch is not (${(r.stderr ?? "").trim().split(/\r?\n/).pop() ?? "import failed"})`);
      continue;
    }
    const [torch, device] = r.stdout.trim().split(/\r?\n/);
    return { ok: true, command: c.command, args: c.args, torch: torch ?? "?", device: device ?? "CPU" };
  }
  const none = notes.every((n) => n.endsWith("not found"));
  return { ok: false, problem: `${none ? "Python was not found" : "Python was found without PyTorch"} (${notes.join("; ")}). ${SETUP_HELP}` };
}

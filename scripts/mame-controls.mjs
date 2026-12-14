import fs from "node:fs";
import readline from "node:readline";

function parseAttrs(raw) {
  const attrs = {};
  const re = /([A-Za-z0-9_:-]+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(String(raw || "")))) attrs[m[1]] = m[2];
  return attrs;
}

/**
 * Stream a MAME -listxml document and collect the control metadata for each
 * machine. Reads a file path or a readable stream (stdin).
 */
export async function readMameXml(input) {
  const stream = typeof input === "string" ? fs.createReadStream(input) : input;
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  const machines = new Map();
  let build = null;
  let current = null;

  for await (const line of rl) {
    if (!build) {
      const b = line.match(/<mame\b[^>]*\bbuild="([^"]*)"/);
      if (b) build = b[1];
    }

    const machineMatch = line.match(/<machine\s+([^>]*)>/);
    if (machineMatch) {
      const attrs = parseAttrs(machineMatch[1]);
      current = {
        name: attrs.name || "",
        cloneof: attrs.cloneof || "",
        input: {},
        controls: [],
      };
    }
    if (!current) continue;

    const inputMatch = line.match(/<input\s+([^>]*?)\/?>/);
    if (inputMatch) {
      current.input = { ...current.input, ...parseAttrs(inputMatch[1]) };
    }

    const controlRe = /<control\s+([^>]*?)\/?>/g;
    let controlMatch;
    while ((controlMatch = controlRe.exec(line))) {
      current.controls.push(parseAttrs(controlMatch[1]));
    }

    if (line.includes("</machine>")) {
      if (current.name) machines.set(current.name, current);
      current = null;
    }
  }

  return { build, machines };
}

/**
 * Resolve controls for a catalog id, falling back to the clone's parent when
 * MAME omits an inherited input definition on the clone.
 */
export function resolveMachine(machines, id) {
  const machine = machines.get(id);
  if (!machine) return null;
  if (machine.controls && machine.controls.length) return machine;
  if (!machine.cloneof) return machine;
  const parent = machines.get(machine.cloneof);
  if (!parent) return machine;
  return {
    ...machine,
    input: { ...parent.input, ...machine.input },
    controls: machine.controls.length ? machine.controls : parent.controls,
  };
}

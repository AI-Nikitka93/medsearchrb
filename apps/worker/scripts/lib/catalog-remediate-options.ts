import { normalizeText } from "../../src/utils/normalize";

export type RemediateOptions = {
  dryRun: boolean;
  groupLimit: number;
  groupOffset: number;
  mergeLimit: number;
  orphanLimit: number;
  normalizedName?: string;
  skipOrphans: boolean;
};

export function parseRemediateArgs(args: string[]): RemediateOptions {
  const applyRequested = args.includes("--apply");
  const dryRunRequested = args.includes("--dry-run");
  if (applyRequested && dryRunRequested) {
    throw new Error("Choose either --dry-run or --apply, not both");
  }

  const readIntArg = (flag: string, fallback: number) => {
    const index = args.indexOf(flag);
    if (index === -1 || !args[index + 1]) {
      return fallback;
    }

    const parsed = Number.parseInt(args[index + 1], 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  };

  const readStringArg = (flag: string) => {
    const index = args.indexOf(flag);
    if (index === -1 || !args[index + 1]) {
      return undefined;
    }

    const value = normalizeText(args[index + 1]);
    return value || undefined;
  };

  return {
    dryRun: !applyRequested,
    groupLimit: readIntArg("--group-limit", 40),
    groupOffset: readIntArg("--group-offset", 0),
    mergeLimit: readIntArg("--merge-limit", 25),
    orphanLimit: readIntArg("--orphan-limit", 40),
    normalizedName: readStringArg("--normalized-name"),
    skipOrphans: args.includes("--skip-orphans"),
  };
}

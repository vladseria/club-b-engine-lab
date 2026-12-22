// The engine as lib/ballers/compute.ts sees it, with one difference: runMatch keeps the raw result it returns, so the check
// can hold the app's compact (computeMatch) against exactly what the engine produced in the same call, without playing the
// match twice. check.mjs points compute.ts's engine import here (an esbuild plugin); nothing else is changed.
import {runMatch as engineRunMatch} from '../../src/index';
export * from '../../src/index';

export const captured: {result: unknown} = {result: null};
export function runMatch(...args: Parameters<typeof engineRunMatch>): ReturnType<typeof engineRunMatch> {
  const run = engineRunMatch(...args);
  captured.result = run.result;
  return run;
}

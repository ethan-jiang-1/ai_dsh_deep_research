/**
 * atomic-fs.ts — re-export pure root leaf `mcp/src/atomic-fs.ts` so keyless callers avoid loading runtime child_process modules.
 */
export { atomicWriteFile, atomicWriteJson, errnoCodeOf } from '../../atomic-fs.ts'

/**
 * detached-session-helpers.ts — 0.3.0 下的「无 Store 游离 Session」测试构造器。
 *
 * 0.2.2 的 `Session.create(id, seed, header)` 静态工厂在 0.3.0 已删除（会话构造走
 * `sessionData` + `Session.fromData(data, { mode: 'create' })`，`SessionStore.create` 也已删除）。
 * 此助手以 `ArraySessionData`（不落盘的数组数据）复刻旧语义，同步构造、无需 Context：
 * 只要求一个可 append / snapshotEvents 的 Session 的契约测试用它即可。
 */
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import { SessionId, SessionLogOffset, buildSessionHeader, checkSessionLog } from '../../vendor/dsh/packages/core/session/src/index.ts'
import type { SessionEvent, SessionHeader, SessionHeaderMeta } from '../../vendor/dsh/packages/core/session/src/index.ts'
import { Session } from '../../vendor/dsh/packages/core/session-store/src/index.ts'
import { ArraySessionData } from '../../vendor/dsh/packages/core/session-data/src/index.ts'
import type { SessionData } from '../../vendor/dsh/packages/core/session-data/src/index.ts'
import { MemorySessionDataService } from '../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
let service: MemorySessionDataService | undefined
function dataService(): MemorySessionDataService {
  service ??= new MemorySessionDataService(new Context())
  return service
}
export function createDetachedSession(
  id: string,
  seed: readonly SessionEvent[] = [],
  header?: SessionHeader | SessionHeaderMeta,
  inheritedEventCount?: SessionLogOffset,
): Session {
  const sid = SessionId(id)
  const full: SessionHeader = header === undefined
    ? buildSessionHeader(sid, { createdAt: 0, delegationDepth: 0 })
    : ('version' in header
      ? { ...header, id: sid }
      : buildSessionHeader(sid, header))
  const log = checkSessionLog(sid, full, [...seed], inheritedEventCount, 'snapshot')
  const data: SessionData = new ArraySessionData(log, dataService())
  return Session.fromData(data, { mode: 'create' })
}
export { buildSessionHeader, SessionId }

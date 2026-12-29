/**
 * queue-scheduler.ts — MCP 任务队列反压与去重队列调度辅助（纯内存状态容器）。
 */

export interface QueuedJobTask {
  readonly jobId: string
  readonly promptText: string
  readonly resume: boolean
}

export class JobQueueScheduler {
  readonly items: QueuedJobTask[] = []

  enqueue(task: QueuedJobTask): void {
    this.items.push(task)
  }

  shift(): QueuedJobTask | undefined {
    return this.items.shift()
  }

  removeAllByJobId(jobId: string): void {
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      if (this.items[i]?.jobId === jobId) this.items.splice(i, 1)
    }
  }

  hasJob(jobId: string): boolean {
    return this.items.some(item => item.jobId === jobId)
  }

  distinctJobIds(): Set<string> {
    return new Set(this.items.map(entry => entry.jobId))
  }

  clear(): void {
    this.items.length = 0
  }

  get length(): number {
    return this.items.length
  }
}

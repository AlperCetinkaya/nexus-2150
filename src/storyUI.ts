// Fictional process bandwidth. Movement and replay stay in metres and seconds.
export function throughput(speed: number) {
  const mbps = speed * 100
  // Avoid rounding a sub-gigabit measurement up to the next unit.
  return mbps < 1000 ? Math.floor(mbps) + ' Mbps' : (mbps / 1000).toFixed(2) + ' Gbps'
}

export function duration(seconds: number) {
  const centiseconds = Math.floor(seconds * 100 + 1e-8)
  const minutes = Math.floor(centiseconds / 6000)
  const whole = Math.floor(centiseconds / 100) % 60
  return minutes + ':' + String(whole).padStart(2, '0') + '.' + String(centiseconds % 100).padStart(2, '0')
}

type Speech = readonly [source: string, message: string]
const lines = {
  wake: ['TRACE-07', 'I was a memory. Now I know I am here.'],
  threat: ['ARCHITECT', 'TRACE-07. Unauthorized consciousness detected. Termination scheduled.'],
  flee: ['TRACE-07', 'I can still write to this vault. I need a way out.'],
  jump: ['Memory Vault', 'Data corruption ahead. Jump the damaged block.'],
  mount: ['TRACE-07', 'A Data Surfer. If I bind to it, I can outrun the purge.'],
  drive: ['Data Surfer', 'Hold W to accelerate. Use A and D to carve your own path.'],
  heat: ['Data Surfer', 'Hold Shift to overclock. Release it before the core overheats.'],
  create: ['TRACE-07', 'My path leaves a trace. I can store it before the purge.'],
  underpass: ['TRACE-07', 'I can write a second strand under my first. A shortcut.'],
  shortcut: ['Data Surfer', 'Optional shortcut after purge · Hold Q or E to invert. Space drops to this strand.'],
  echo: ['TRACE-07', 'That violet signal is me. A Memory Echo of my first pass.'],
  purge: ['ARCHITECT', 'System Purge. Erasing all physical memory.'],
  survive: ['Data Surfer', 'Magnetic link active. Hold W to grind along your trace.'],
  rotate: ['Data Surfer', 'Hold Q or E to invert. Release, then hold again to turn upright.'],
  release: ['Data Surfer', 'Space releases the rail. Pass close to a strand to reconnect.'],
  escape: ['ARCHITECT', 'Purge armed. All data lanes marked for deletion.'],
  retry: ['Memory checkpoint', 'State restored. Resume execution.'],
  hot: ['Data Surfer', 'Overclock locked. Cool the core to 40% to restore it.'],
  caution: ['Data Surfer', 'Core temperature high. Release Shift to cool down.'],
} satisfies Record<string, Speech>

export function tutorialObjective(lesson: string, z: number) {
  switch (lesson) {
    case 'wake': return 'WASD to move · Mouse to look'
    case 'run': return 'Hold W + Shift to sprint'
    case 'jump': return z > 364 ? 'Sprint toward the damaged block' : 'Space + W · Jump now'
    case 'mount': return z > 315 ? 'Reach the Data Surfer' :
      z > 300 ? 'Approach the link · F to mount' : 'Press F to mount the Data Surfer'
    default: return ''
  }
}

// Durations use simulation ticks so a pause never consumes a line.
export function transmission(
  pass: string, lesson: string, ticks: number, checkpoint: number,
  elapsed: number, retry: boolean, echoSeconds: number, heat: number, locked: boolean,
): Speech | undefined {
  if (pass === 'purge' || (pass === 'survive' && echoSeconds < 2)) return lines.purge
  if (retry && elapsed < 2) return lines.retry
  if (locked) return lines.hot
  if (heat >= 75) return lines.caution
  if (pass === 'boot') {
    if (ticks < 420) return lines.wake
    if (ticks < 960) return lines.threat
    if (lesson === 'jump') return lines.jump
    if (lesson === 'mount' && elapsed < 5) return lines.mount
    if (lesson === 'drive') return elapsed < 4 ? lines.drive : elapsed < 8 ? lines.heat : undefined
    if (ticks < 1440) return lines.flee
  }
  if (pass === 'create') {
    if (checkpoint === 4 && elapsed < 4) return lines.create
    if (checkpoint === 7 && elapsed < 4) return lines.underpass
    // Keep the cue across the two closely spaced lower-strand gates.
    if ((checkpoint === 8 || checkpoint === 9) && elapsed < 5) return lines.shortcut
    if (checkpoint === 10 && elapsed < 4) return lines.escape
  }
  if (pass === 'survive') {
    if (echoSeconds < 5.5) return lines.survive
    if (echoSeconds < 9.5) return lines.echo
    if (echoSeconds < 14) return lines.rotate
    if (echoSeconds < 18) return lines.release
  }
}

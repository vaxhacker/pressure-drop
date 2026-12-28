// Plain scripts keep the downloaded edition playable from a folder, too.
const { data, links, waves } = window.pressureDrop
const el = id => document.getElementById(id)
const audio = el('music')
const progress = el('progress')
const canvas = document.querySelector('canvas')
const tabs = [...document.querySelectorAll('.tabs button')]
const full = {
  source: el('recording'),
  first: 0, count: 24, length: 450, wave: waves[0], position: 0,
}
const sample = { source: el('mp3'), first: 8, count: 8, length: 45, wave: waves[1], position: 0 }
let mix, track, hour
let shareTimer, pendingSeek

const pad = n => String(n).padStart(2, '0')
const stamp = t => `${Math.floor(t / 3600)}:${pad(Math.floor(t / 60) % 60)}:${pad(Math.floor(t) % 60)}`
const duration = recording => recording.length * recording.count

function highlight() {
  for (const row of el('list').children) {
    const current = Number(row.dataset.index) === track
    row.classList.toggle('active', current)
    row.querySelector('button').setAttribute('aria-current', String(current))
  }
}

function browse(index) {
  hour = index
  tabs.forEach((tab, n) => { tab.setAttribute('aria-pressed', String(n === index)) })
  el('list').replaceChildren()
  // Clicking outside the eight excerpts always returns to the full recording.
  const target = mix === sample && index === 1 ? sample : full
  for (let j = index * 8; j < index * 8 + 8; j++) {
    const [title, , instruments] = data[j]
    const start = (j - target.first) * target.length
    const row = el('passage').content.firstElementChild.cloneNode(true)
    row.dataset.index = j
    row.querySelector('.num').textContent = pad(j + 1)
    row.querySelector('strong').textContent = title
    row.querySelector('small').textContent = instruments
    row.querySelector('time').textContent = stamp(start)
    const live = row.querySelector('a')
    live.href = links[j].url
    live.setAttribute('aria-label', `Open ${title} in WaterfallSim`)
    row.querySelector('button').onclick = () => cue(target, start, true)
    el('list').append(row)
  }
  highlight()
}

function draw() {
  const { width, height } = canvas.getBoundingClientRect()
  const ratio = window.devicePixelRatio || 1
  const w = Math.round(width * ratio)
  const h = Math.round(height * ratio)
  if (w !== canvas.width || h !== canvas.height) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, w, h)
  const bars = Math.floor(width / 3.5)
  const position = mix.position / duration(mix)
  for (let j = 0; j < bars; j++) {
    const size = mix.wave[Math.floor(j * mix.wave.length / bars)] / 100 * h
    ctx.fillStyle = j / bars <= position ? '#91f2ce' : '#62737c'
    ctx.fillRect(j * w / bars, (h - size) / 2, Math.max(1, w / bars * .57), size)
  }
  ctx.fillStyle = '#e8fff5'
  ctx.fillRect(Math.min(w - 2, position * w), 0, ratio * 1.6, h)
}

function display(seconds) {
  mix.position = Math.min(duration(mix), Math.max(0, seconds))
  const index = mix.first + Math.min(mix.count - 1, Math.floor(mix.position / mix.length))
  if (index !== track) {
    track = index
    const [title, scene, , note] = data[index]
    const { tempo, water, listen } = links[index]
    el('track').textContent = title
    el('thought').textContent = note
    el('tag').textContent = `${pad(index + 1)}  /  ${tempo} BPM  ·  ${scene}`
    el('map').textContent = `${pad(index + 1)}  ${water} → ${listen}`
    if (hour !== Math.floor(index / 8)) browse(Math.floor(index / 8))
    else highlight()
    if ('mediaSession' in navigator && 'MediaMetadata' in window) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title, artist: 'The Waterfall Co. Audio Engineering Team', album: 'Pressure Drop',
        artwork: [{ src: 'glass-vein.webp', type: 'image/webp' }],
      })
    }
  }
  progress.value = mix.position
  el('now').textContent = stamp(mix.position)
  progress.setAttribute('aria-valuetext', stamp(mix.position))
  draw()
}

function controls() {
  const playing = !audio.paused && !audio.ended
  el('play').setAttribute('aria-label', playing ? 'Pause' : 'Play')
  el('icon').setAttribute('d', playing ? 'M5 4H10V20H5ZM14 4H19V20H14Z' : 'M6 3L21 12 6 21Z')
}

function failed() {
  el('message').textContent = 'The recording could not load. Press Play to retry or use a download link below.'
  controls()
}

function play() {
  if (audio.error) {
    cue(mix, mix.position, true)
    return
  }
  if (mix.position === duration(mix)) seek(0)
  el('message').textContent = ''
  const active = mix
  audio.play().catch(error => {
    if (active !== mix || error.name === 'AbortError') return
    if (error.name === 'NotAllowedError') el('message').textContent = 'Press Play to resume.'
    else failed()
  })
}

function seek(seconds) {
  display(seconds)
  // A tap before the headers arrive supersedes the previous requested time.
  if (audio.readyState) {
    pendingSeek = undefined
    audio.currentTime = mix.position
  } else pendingSeek = mix.position
}

function descriptions(recording) {
  const time = seconds => `${stamp(seconds).padStart(8, '0')}.000`
  const lines = data.slice(recording.first, recording.first + recording.count).map(([title, , , note], n) => [
    `${time(n * recording.length)} --> ${time((n + 1) * recording.length)}`, title, note,
  ].join('\n'))
  return `data:text/vtt;charset=utf-8,${encodeURIComponent(`WEBVTT\n\n${lines.join('\n\n')}\n`)}`
}

function cue(recording, seconds, autoplay) {
  if (recording !== mix || audio.error) {
    audio.pause()
    mix = recording
    hour = track = undefined
    progress.max = duration(mix)
    el('end').textContent = stamp(duration(mix))
    el('full').setAttribute('aria-pressed', String(mix === full))
    el('sample').setAttribute('aria-pressed', String(mix === sample))
    el('message').textContent = ''
    el('descriptions').src = descriptions(mix)
    audio.src = mix.source.href
    audio.volume = 10 ** (-3.5 / 20)
    audio.load()
  }
  seek(seconds)
  if (autoplay) play()
}

function choose(recording) {
  if (mix === recording) play()
  else cue(recording, recording.position === duration(recording) ? 0 : recording.position, true)
}

function openLink() {
  const [, mode, seconds] = location.hash.match(/^#(t|sample)=(\d+(?:\.\d+)?)$/) || []
  const recording = mode === 'sample' ? sample : full
  audio.pause()
  cue(recording, Number(seconds) < duration(recording) ? Number(seconds) : 0, false)
}

async function share() {
  const url = new URL(location.href)
  url.search = ''
  const time = Math.floor(mix.position === duration(mix) ? 0 : mix.position)
  url.hash = mix === sample ? `sample=${time}` : time ? `t=${time}` : ''
  clearTimeout(shareTimer)
  el('share').hidden = true
  try {
    await navigator.clipboard.writeText(url.href)
    el('copy').textContent = 'Copied'
    shareTimer = setTimeout(() => { el('copy').textContent = 'Copy link' }, 2000)
  } catch {
    el('share').value = url.href
    el('share').hidden = false
    el('share').select()
  }
}

tabs.forEach((tab, n) => { tab.onclick = () => browse(n) })
document.addEventListener('click', event => {
  if (event.target.closest('a[href^="https://thewaterfall.co/"]')) audio.pause()
})
el('copy').hidden = !/^https?:$/.test(location.protocol)
el('copy').onclick = share
el('play').onclick = () => audio.paused ? play() : audio.pause()
el('prev').onclick = () => cue(mix, Math.max(0, track - mix.first - 1) * mix.length, true)
el('next').onclick = () => cue(mix, (track - mix.first + 1) % mix.count * mix.length, true)
el('full').onclick = () => choose(full)
el('sample').onclick = () => choose(sample)
progress.oninput = () => seek(Number(progress.value))
audio.onloadedmetadata = () => {
  if (pendingSeek !== undefined && audio.readyState) seek(pendingSeek)
}
audio.ontimeupdate = () => { if (audio.readyState && pendingSeek === undefined) display(audio.currentTime) }
audio.onplay = audio.onpause = controls
audio.onended = () => { display(duration(mix)); controls() }
audio.onerror = failed
if ('mediaSession' in navigator) {
  for (const [action, button] of [['previoustrack', 'prev'], ['nexttrack', 'next']]) {
    try { navigator.mediaSession.setActionHandler(action, () => el(button).click()) }
    catch { /* Some browsers only implement the standard play/pause controls. */ }
  }
}
window.addEventListener('resize', draw)
window.addEventListener('hashchange', openLink)
openLink()

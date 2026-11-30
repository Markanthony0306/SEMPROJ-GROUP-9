const manilaDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})
const manilaTime = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Manila',
  hour: 'numeric',
  minute: '2-digit'
})

export function displayDate(value, fallback = '—') {
  return value && Number.isFinite(new Date(value).getTime())
    ? manilaDate.format(new Date(value))
    : fallback
}

export function displayDateTime(value, fallback = '—') {
  const date = displayDate(value, '')
  return date ? `${date}, ${manilaTime.format(new Date(value))}` : fallback
}

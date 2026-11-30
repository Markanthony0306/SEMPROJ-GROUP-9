export const CHART_CDN_URL = 'https://cdn.jsdelivr.net/npm/chart.js@4.5.1/dist/chart.umd.min.js'

let chartPromise

// Share the download across cards and StrictMode mounts; allow retry after a failed request.
export function loadChart() {
  if (window.Chart) return Promise.resolve(window.Chart)
  if (chartPromise) return chartPromise
  chartPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      clearTimeout(timeout)
      script.onload = null
      script.onerror = null
      script.remove()
      chartPromise = undefined
      reject(new Error('Chart.js could not load.'))
    }
    const timeout = setTimeout(fail, 15000)
    script.src = CHART_CDN_URL
    script.async = true
    script.crossOrigin = 'anonymous'
    script.integrity = 'sha384-jb8JQMbMoBUzgWatfe6COACi2ljcDdZQ2OxczGA3bGNeWe+6DChMTBJemed7ZnvJ'
    script.onload = () => {
      if (!window.Chart) return fail()
      clearTimeout(timeout)
      resolve(window.Chart)
    }
    script.onerror = fail
    document.head.appendChild(script)
  })
  return chartPromise
}

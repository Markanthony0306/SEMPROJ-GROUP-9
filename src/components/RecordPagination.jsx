import { useContext, useState } from 'react'
import { DashboardDataContext } from './DashboardDataContext'

const PAGE_SIZE = 10

export function useRecordPage(records, filterKey) {
  const [selection, setSelection] = useState({ page: 1, filterKey, animate: false })
  const pageCount = Math.max(1, Math.ceil(records.length / PAGE_SIZE))
  const page = selection.filterKey === filterKey ? Math.min(selection.page, pageCount) : 1
  const start = (page - 1) * PAGE_SIZE

  // Keep the corrected page when a filter or refreshed list changes.
  if (page !== selection.page || filterKey !== selection.filterKey) {
    setSelection({ page, filterKey, animate: false })
  }

  return {
    page,
    pageCount,
    items: records.slice(start, start + PAGE_SIZE),
    first: records.length ? start + 1 : 0,
    last: Math.min(start + PAGE_SIZE, records.length),
    total: records.length,
    animate: selection.animate,
    select: (next) => {
      if (next >= 1 && next <= pageCount && next !== page) {
        setSelection({ page: next, filterKey, animate: true })
      }
    }
  }
}

export default function RecordPagination({ label, pagination }) {
  const { ready } = useContext(DashboardDataContext)
  const { page, pageCount, first, last, total, select } = pagination
  if (!ready && total === 0) return null
  return (
    <div className="record-pagination">
      <span role="status">
        {total ? `${first}–${last} of ${total}` : '0 records'}
        {pageCount > 1 && ` · Page ${page} of ${pageCount}`}
      </span>
      {pageCount > 1 && (
        <nav aria-label={`${label} pagination`} data-rocky-avoid>
          <button type="button" aria-disabled={page === 1} onClick={() => select(page - 1)}>Previous</button>
          <button type="button" aria-disabled={page === pageCount} onClick={() => select(page + 1)}>Next</button>
        </nav>
      )}
    </div>
  )
}

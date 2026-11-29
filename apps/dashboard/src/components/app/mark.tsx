export function Mark({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" fill="currentColor">
      <path d="M16 1.2 1.4 11.6A14.6 3.65 0 0 0 30.6 11.6ZM5.4 15.51A14.6 3.65 0 0 0 26.6 15.51V18.2A10.6 2.65 0 0 1 5.4 18.2ZM5.4 20.2A10.6 2.65 0 0 0 26.6 20.2V22.4A10.6 2.65 0 0 1 5.4 22.4ZM7.6 27H11.4V30.6H7.6ZM20.6 27H24.4V30.6H20.6Z" />
    </svg>
  )
}

// The app mark in the panel's top bar and the wizard header (the user's main colour); replaces the logo image there.
export default function AppMark() {
  return (
    <svg className="app-mark" viewBox="-100 -100 200 200" fill="none" stroke="currentColor" aria-hidden="true">
      <circle r="92" strokeWidth="10" />
      <circle r="62" strokeWidth="10" strokeDasharray="40 18" />
      <circle r="26" fill="currentColor" stroke="none" />
    </svg>
  );
}

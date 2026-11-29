/** Lightweight fallback shown only while a page's code chunk downloads for the first time. */
export default function PageLoader({ inline = false }: { inline?: boolean }) {
  return (
    <>
      <div className="fixed inset-x-0 top-0 z-[9999] h-0.5 overflow-hidden bg-indigo-100/40">
        <div className="h-full w-1/3 animate-[sb-page-load_0.9s_ease-in-out_infinite] rounded-full bg-indigo-600" />
      </div>
      <style>{"@keyframes sb-page-load{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}"}</style>
      {!inline && <div className="min-h-screen" />}
    </>
  );
}

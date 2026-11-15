// "DUMUN Vidhan Sabha" lockup. Pure markup: the lettering is all CSS (.wm in globals.css).
export default function Wordmark() {
  return (
    <span className="wm" role="img" aria-label="DUMUN Vidhan Sabha">
      <span className="wm-a" aria-hidden="true">DUMUN</span>
      <span className="wm-b" aria-hidden="true">Vidhan Sabha</span>
    </span>
  );
}

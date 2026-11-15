import Link from 'next/link';

export default function Home() {
  return (
    <>
      <section className="arch">
        <h1>Your pass is waiting inside.</h1>
        <p className="lede">Sign in with the email you registered with. Your QR appears as soon as you are signed in.</p>
      </section>

      <div className="doors">
        <Link className="btn" href="/attendee">I’m attending</Link>
        <Link className="btn alt" href="/organiser">I’m on the organising committee</Link>
      </div>

      <h2 className="sec">How it works</h2>
      <ol className="steps">
        <li><b>Sign in</b><span>Google or email and password both work. Use the email you registered with.</span></li>
        <li><b>Show your entry QR</b><span>Hold it up at the entry desk. It scans once.</span></li>
        <li><b>Your food QR replaces it</b><span>When entry closes, the same screen switches on its own. Show it at the food counter.</span></li>
      </ol>
    </>
  );
}

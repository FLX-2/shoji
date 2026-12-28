import { useEffect, useState } from "react";
import { encode } from "uqr";
import { stop } from "../shell/focus";
import { Confirm } from "../shell/Confirm";
import type { PhoneLink } from "../phone/usePhone";
import type { Prefs } from "./prefs";
import { SwitchRow } from "./SwitchRow";

/** The page's address on the phone. What follows "#" stays in the phone's browser and is never sent over the network. */
export const phoneAddress = (host: string, port: number, key: string) => `http://${host}:${port}/#${key}`;

/** An address as a code for a camera: dark squares on paper in either theme, since some cameras can't read the other
 *  way round. */
function Code({ address }: { address: string }) {
  const { data, size } = encode(address, { ecc: "M", border: 3 });
  const squares = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <svg className="qr" data-theme="light" role="img" aria-label="Code for your phone's camera" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges">
      <path d={squares} />
    </svg>
  );
}

function ago(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) return "Here now";
  return minutes < 60 ? `Last here ${minutes} min ago` : `Last here ${Math.floor(minutes / 60)} h ago`;
}

type Way = "home" | "tailscale";

/** Settings' page for Shoji on the person's phone: on or off, the code that pairs one, and the phones that have it. */
export function PhonePage({
  prefs,
  onChange,
  phone,
  onCopied,
}: {
  prefs: Prefs;
  onChange: (change: Partial<Prefs>) => void;
  phone: PhoneLink;
  onCopied: () => void;
}) {
  const { open, problem, phones, renew, look } = phone;
  const [picked, setPicked] = useState<Way | null>(null);
  const [asked, setAsked] = useState(false);
  // The code opens this computer's threads to whoever scans it, so once a phone has it, it's shown only when asked for.
  const [shown, setShown] = useState(false);
  const [asking, setAsking] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  // How long ago a phone was here moves on by itself, and the code follows the computer to another network.
  const [, setTick] = useState(0);
  useEffect(() => {
    look();
    const timer = setInterval(() => {
      setTick((n) => n + 1);
      look();
    }, 10_000);
    return () => clearInterval(timer);
  }, [look]);
  const ways: [Way, string][] = [
    ...(open?.home ? [["home", "On this network"] as [Way, string]] : []),
    ...(open?.tailscale ? [["tailscale", "From anywhere"] as [Way, string]] : []),
  ];
  const way = ways.some(([id]) => id === picked) ? picked : ways[0]?.[0];
  const host = way === "tailscale" ? open?.tailscale : open?.home;
  const address = open && host ? phoneAddress(host, open.port, open.key) : null;
  const showsCode = shown || (!phones.length && !asked);
  return (
    <>
      <div className="card">
        <SwitchRow
          label="Shoji on your phone"
          description="Follow your threads from your phone's browser: read a plan, answer when a step asks, see what changed and accept it, or start something new. This computer serves the page itself, so there's no account and nothing to install. It has to be on, with Shoji open."
          on={prefs.phone}
          onToggle={() => onChange({ phone: !prefs.phone })}
        />
        {prefs.phone && problem && (
          <div className="srow">
            <div>
              <b>Couldn't open the page</b>
              <span className="d">{problem}</span>
            </div>
          </div>
        )}
        {prefs.phone && open && !address && (
          <div className="srow">
            <div>
              <b>This computer isn't on a network</b>
              <span className="d">Join the network your phone is on, and the code shows here.</span>
            </div>
          </div>
        )}
      </div>
      {prefs.phone && address && (
        <section className="sgroup" aria-labelledby="s-pair">
          <h2 id="s-pair" className="k">
            {phones.length ? "Your phones" : "Pair your phone"}
          </h2>
          <div className="card">
            {showsCode && (
              <div className="pair">
                <Code address={address} />
                <div>
                  {ways.length > 1 && (
                    <div className="seg" role="radiogroup" aria-label="Where the code works">
                      {ways.map(([id, label]) => (
                        <button key={id} type="button" role="radio" aria-checked={way === id} tabIndex={stop(way === id)} onClick={() => setPicked(id)}>
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  <p>Point your phone's camera at the code and open the link.</p>
                  <p className="d">
                    {way === "tailscale"
                      ? "It works anywhere your phone is signed in to the same Tailscale as this computer."
                      : ways.length > 1
                        ? "It works while your phone is on the same network as this computer."
                        : "It works while your phone is on the same network as this computer. To use it from anywhere, put Tailscale on both, and this page offers a code for that too."}
                  </p>
                  <p className="d">
                    Your computer may ask whether Shoji can accept connections. Say yes for private networks. To keep it like an app,
                    add the page to your phone's home screen.
                  </p>
                  <p className="d">Whoever scans it can do what you can do in your threads, so keep the code to yourself.</p>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => navigator.clipboard.writeText(address).then(onCopied, () => setTrouble("The link couldn't be copied."))}
                  >
                    Copy the link
                  </button>
                </div>
              </div>
            )}
            {phones.map((p) => (
              <div key={p.id} className="srow">
                <div>
                  <b>{p.name}</b>
                  <span className="d">{ago(p.at)}</span>
                </div>
              </div>
            ))}
            <div className="srow">
              <div>
                <b>New code</b>
                <span className="d">{trouble ?? "Makes a new code and cuts off every phone that used the old one."}</span>
              </div>
              <span className="acts">
                {asking ? (
                  <Confirm
                    ask="Cut off every phone?"
                    yes="Make a new code"
                    onNo={() => setAsking(false)}
                    onYes={() => {
                      setAsking(false);
                      renew().then(
                        () => {
                          setShown(true);
                          setTrouble(null);
                        },
                        (error) => setTrouble(String(error)),
                      );
                    }}
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        setAsked(true);
                        setShown(!showsCode);
                      }}
                    >
                      {showsCode ? "Hide the code" : "Show the code"}
                    </button>
                    <button type="button" className="btn sm" onClick={() => setAsking(true)}>
                      Make a new code
                    </button>
                  </>
                )}
              </span>
            </div>
          </div>
        </section>
      )}
    </>
  );
}

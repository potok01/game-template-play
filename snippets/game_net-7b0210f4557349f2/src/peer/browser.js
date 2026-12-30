// The browser's side of browser.rs.
const CONNECTING = 0, OPEN = 1, CLOSED = 2;
// Chrome stops trying an address after 15 seconds, Firefox after 10. Each time an address is
// added they start afresh, even if they knew it.
const REMIND_EVERY = 5000;

const peers = new Map();
let last = 0;

export function open(urls, username, credential, offer, patience) {
  const iceServers = urls.length ? [{ urls, username, credential }] : [];
  const connection = new RTCPeerConnection({ iceServers });
  // Lightyear does its own ordering and resending, so late packets are useless.
  const channel = connection.createDataChannel("game", {
    negotiated: true, id: 0, ordered: false, maxRetransmits: 0,
  });
  channel.binaryType = "arraybuffer";
  const peer = { connection, channel, state: CONNECTING, received: [], theirs: [], reminded: -Infinity };
  channel.onopen = () => { if (peer.state === CONNECTING) peer.state = OPEN; };
  channel.onclose = () => { peer.state = CLOSED; };
  channel.onmessage = ({ data }) => peer.received.push(new Uint8Array(data));
  // Before that it only means that the other side is not there yet.
  connection.onconnectionstatechange = () => {
    if (connection.connectionState === "failed" && peer.state === OPEN) peer.state = CLOSED;
  };
  describe(peer, offer, patience).catch((error) => fail(peer, error));
  peers.set(++last, peer);
  return last;
}

function fail(peer, error) {
  console.warn("connection failed:", error);
  peer.state = CLOSED;
}

async function describe(peer, offer, patience) {
  const { connection } = peer;
  // Chrome stops looking for our addresses once it reaches the other side, as it does right away
  // on the same network. So it hears where they are only after that, or our answer would lack some.
  const isCandidate = (line) => line.startsWith("a=candidate:");
  const lines = offer?.split("\r\n") ?? [];
  if (offer) {
    const sdp = lines.filter((line) => !isCandidate(line)).join("\r\n");
    await connection.setRemoteDescription({ type: "offer", sdp });
  }
  await connection.setLocalDescription();
  await new Promise((resolve) => {
    const enough = [];
    const check = () => {
      const { sdp } = connection.localDescription;
      if (connection.iceGatheringState === "complete" || enough.some((e) => sdp.includes(e))) resolve();
    };
    connection.addEventListener("icegatheringstatechange", check);
    connection.addEventListener("icecandidate", check);
    // Looking takes longest while the game is still loading. First only an address seen from
    // outside will do, then any address, and in the end it gives up.
    for (const [time, address] of [[patience, " typ srflx"], [12_000, "a=candidate:"], [30_000, ""]]) {
      setTimeout(() => { enough.push(address); check(); }, time);
    }
    check();
  });
  peer.description = connection.localDescription.sdp;
  peer.theirs = lines.filter(isCandidate);
}

export function description(id) { return peers.get(id).description; }

export function accept(id, answer) {
  const peer = peers.get(id);
  peer.connection.setRemoteDescription({ type: "answer", sdp: answer }).then(() => {
    peer.theirs = answer.split("\r\n").filter((line) => line.startsWith("a=candidate:"));
  }).catch((error) => fail(peer, error));
}

export function state(id) {
  const peer = peers.get(id);
  const now = performance.now();
  if (peer.state === CONNECTING && peer.theirs.length && now - peer.reminded > REMIND_EVERY) {
    peer.reminded = now;
    for (const line of peer.theirs) {
      const candidate = line.slice("a=".length);
      peer.connection.addIceCandidate({ candidate, sdpMid: "0", sdpMLineIndex: 0 }).catch(() => {});
    }
  }
  return peer.state;
}

export function send(id, packet) {
  const { channel } = peers.get(id);
  // `packet` is a view of the game's memory, which is about to change.
  if (channel.readyState === "open") channel.send(packet.slice());
}

export function receive(id) { return peers.get(id).received.shift(); }

export function close(id) {
  peers.get(id).connection.close();
  peers.delete(id);
}

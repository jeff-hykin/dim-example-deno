# dim-example-deno

This is an example app for dimos desktop.

# Install

Desktop → App Store → **Install From URL** → `github.com/jeff-hykin/dim-example-deno`

or in the command line:

```sh
dimos-desktop install github.com/jeff-hykin/dim-example-deno
```

# This Stack

React + Vite + Deno + [zenoh-deno](https://github.com/jeff-hykin/zenoh-deno), with the whole UI from
[dimos-react](https://github.com/jeff-hykin/dimos-react) (Desktop-themed components, vendored in
`src/vendor/dimos-react/`)

- watch/read/write files
- efficiently watch zero-copy zenoh topics
- run background jobs

![the whole React page inside Desktop](docs/images/page.png)

## 1. Build

Run `nix build .#dimosApp`

There is no npm here: `deno.json` holds every dependency (`npm:` and `jsr:` imports) and task, and
`deno.lock` pins them. Vite and Vitest run through deno (`deno task build`, `deno task test`),
`deno check` typechecks, and Vite gets the tests' `jsr:` package (`@dimos/msgs`) from esm.sh
(`tools/jsr_from_esm_sh.ts`). The flake builds the page offline: `deno install --frozen` is a
fixed-output derivation (one hash per system, since rollup's and esbuild's native parts differ), and
Vite runs against that `node_modules` with `--cached-only`. After changing `deno.json`'s imports or
`deno.lock`, `deno task update-hashes` refreshes this machine's hash in `flake.nix`.

## 2. Server reads `DIMOS_APP` for the socket address

`backend/main.ts`:

```ts
const app = JSON.parse(Deno.env.get("DIMOS_APP") ?? "{}") as {
  name?: string;
  socket?: string;
  dataDir?: string;
  desktopUrl?: string;
  zenohConnect?: string;
  zenohPrefix?: string;
};

if (app.socket) {
  Deno.serve({ path: app.socket, transport: "unix" }, serve);
} else {
  // outside Desktop: `deno task serve` serves on a port (open http://localhost:8787/)
  Deno.serve({ port: Number(flag("port") ?? 8787) }, serve);
}
```

## Listen to Topics

`backend/robot.ts` connects to zenoh, decodes `/odom` with `@dimos/msgs`, and keeps a distance/speed
summary.

```ts
const session: Session = await open(new Config(zenohConnect), { zenohVersion: "1.6.2" });
await session.declareSubscriber("dimos/odom/geometry_msgs.PoseStamped", {
  handler: (sample) => {
    const { header, pose: { position } } = PoseStamped.decode(sample.payload().toBytes());
    // ... distance and speed since the server started
  },
});
```

## Backend informing the Frontend

Typically the frontend calls the backend (http request), but when we want to go in the opposite
direction (ex: file watcher) we use zenoh-gateway. We put it on `<zenohPrefix>/frontend/<topic>`
reaches every open page through Desktop's zenoh-gateway.

This allows us to have one connection that is managing bandwidth prioritisation for all
backend-to-frontend data.

```ts
const publisher = await session.declarePublisher(`${zenohPrefix}/frontend/odom`);
const timer = setInterval(() => publisher.put(JSON.stringify(summary)).catch(() => {}), 500);
```

## Public and private endpoints

```ts
if (route === "GET /api/hello") {
  const { launch } = await desktop("GET", "/gateways/dimos/active").catch(() => ({ launch: null }));
  return json({
    shape: "Deno",
    running: launch ? `${launch.blueprint} (${launch.phase})` : null,
    notes: (await readNotes()).length,
    odom: (await robot)?.summary() ?? null,
  });
}
```

`provides:` is an OpenAPI 3.1 document (dimos.yaml spec v1.3):

```yaml
provides:
  openapi: 3.1.0
  info: { title: Example (Deno), version: 1.0.0 }
  x-private: # only this app's own pages may call these
    - api/internal/*
  paths:
    /api/hello:
      get:
        summary: Who this app is, what dimos is running right now, and how many notes it holds
        x-dimos-role: context # in the agent's context while the app is focused
    /api/notes:
      post:
        summary: Add a note to the app's list (the person gets a notification)
        requestBody:
          content:
            application/json:
              schema:
                type: object
                properties:
                  text: { type: string, description: the note }
```

![api/hello with the server's odom summary](docs/images/own-server.png)

## Zero-copy frames through zenoh shared memory

`backend/zero_copy.ts` sends 8 MiB frames to a second process, copied vs written once into shared
memory and read in place.

```ts
const provider = await ShmProvider.create(frameBytes * 4, { zenohVersion: "1.6.2" });
const frame = await provider.allocAsync(frameBytes);
// a real producer renders the frame straight into frame.bytes()
await publisher.put(frame);
```

![zero-copy demo results: copied vs shared memory](docs/images/zero-copy.png)

## On the page: decoded topics in React

`src/dim.ts` connects (dim-app vendored in `src/dim-app/`); `src/sections/Topics.tsx` subscribes in
an effect, which returns the unsubscribe.

```ts
export function connectDimApp(): DimApp {
  return new DimApp({
    msgDecodeEndpoint: "../../gateways/dimos/msgs.js",
    connectOptions: { heartbeatHz: 5, heartbeatMisses: 3 },
  });
}
```

```tsx
useEffect(() => {
  return dim.subscribe<PoseStamped>(topic, (message) => {
    if (message instanceof Uint8Array) {
      return;
    }
    setPose(toPose2d(message));
  }, { type: "geometry_msgs.PoseStamped", delivery: "latest", maxHz: 20 });
}, [dim, topic]);
```

## The UI: dimos-react

Every button, input, card, table and toast is a
[dimos-react](https://github.com/jeff-hykin/dimos-react) component, vendored into
`src/vendor/dimos-react/` (its tag and commit are in `src/vendor/dimos-react/VERSION`) so the build
needs no network: `deno task vendor-dimos-react v0.3.7` re-vendors it at another tag (it copies the
tag's TypeScript source, only what `src/index.ts` reaches; Deno and Vite compile it as-is).
`AppProvider` follows Desktop's skin, corners and insets live, so the page looks like Desktop in
every skin with no CSS of its own.

```tsx
// src/main.tsx
createRoot(document.getElementById("root")!).render(
  <AppProvider>
    <App dim={connectDimApp()} />
  </AppProvider>,
);
```

```tsx
// src/sections/Topics.tsx
<Section
  title="1 · Subscribe to a topic and decode it"
  note={`zenoh-gateway → \`dimos/${topic}/...\``}
>
  <Row gap={28} wrap>
    <Stat label="x" value={pose ? pose.x.toFixed(2) : "—"} />
    <Stat label="yaw" value={pose ? pose.yawDegrees.toFixed(0) : "—"} unit={pose && "°"} />
  </Row>
  <TopicInput value={topic} onChange={setTopic} />
</Section>;
```

## On the page: call an RPC

`src/sections/Rpcs.tsx` lists the running blueprint's RPCs (`GET /gateways/dimos/active/modules`:
docs, params, skills) and calls one only on a click (an RPC can move the robot), with dim-app's
`dim.call("<address>.<method>", kwargs)`: a zenoh query on `dimos/rpc/<address>/<method>`, as
modules call each other, with messages converted by the method's signature. An instance's address
(`runs/<hex>/modules/arm`) isn't in the gateway's listing: the run's Coordinator gives it.

```ts
// [class, qualified path, RPC names, address, instance name] per instance; the gateway's id is the
// name lowercased (a namespaced one's with `/` as `:`)
const instances = await dim.call<Instance[]>("Coordinator.list_modules");
const status = await dim.call(`${address}.status`); // rejects with a DimRpcError
```

## What the page may do on zenoh: `dimos.yaml` (spec v1.2)

Desktop's zenoh-gateway refuses anything the page does on zenoh that `zenoh:` doesn't allow (zenoh's
own ACL config):

```yaml
spec-version: v1.4
zenoh:
  default_permission: deny
  read:
    - id: odom
      messages: [declare_subscriber, put] # subscribe, and receive its samples
      key_exprs: ["dimos/**/geometry_msgs.PoseStamped"]
      permission: allow
    - id: rpc
      messages: [query, reply] # dim.call(): any module's RPCs, since the picker lists them all
      key_exprs: ["dimos/rpc/**"]
      permission: allow
  write:
    - id: drive
      messages: [put] # the cmd_vel publisher and its deadman
      key_exprs: ["dimos/**/geometry_msgs.Twist"]
      permission: allow
```

## Develop

```sh
deno install
deno task build && deno task serve   # http://localhost:8787 (or `deno task dev` for Vite's hot reload)
deno task check && deno task test && deno fmt && deno lint
dimos-desktop app check .            # dimos.yaml declares everything it calls
```

## Files

- `dimos.yaml`: the contract with Desktop (what it calls, what it offers)
- `flake.nix`: `nix build .#dimosApp`
- `index.html`, `src/`: the page (`src/sections/` is one file per thing it shows;
  `src/vendor/dimos-react/` the UI library)
- `backend/main.ts`: the server; `backend/robot.ts`: its zenoh session; `backend/zero_copy.ts`: the
  zero-copy demo
- `icon.svg`: its icon

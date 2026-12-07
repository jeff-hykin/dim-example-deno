// 8: RPCs (dimos.yaml: @dimos-gateway GET /active/modules lists them, zenoh `dimos/rpc/**` finds and calls them);
// listing is safe, calling only on a click
import { useEffect, useState } from "react";
import type { DimApp } from "../dim.ts";
import { json } from "../api.ts";
import { Button, Row, Select, Text, TextInput } from "../ui.ts";
import { Output, type Result, Section } from "./Section.tsx";

/** GET /gateways/dimos/active/modules: each running instance and its RPCs (skills have skill: true) */
interface Modules {
  modules: {
    id: string;
    rpcs: { name: string; doc: string; params: { name: string }[] | null; skill: boolean | null }[];
  }[];
}
type Rpc = Modules["modules"][number]["rpcs"][number] & { rpc: string; call: string };
/** Coordinator.list_modules: [class, qualified path, RPC names, address, instance name] per instance */
type Instance = [string, string, string[], string, string];

/** Each running instance's RPC address (it serves `dimos/rpc/<address>/<method>`), by the gateway's id for it. */
async function rpcAddresses(dim: DimApp): Promise<Map<string, string>> {
  const instances = await dim.call<Instance[]>("Coordinator.list_modules");
  // the gateway's id: a namespaced instance's name with `/` as `:`, else its name lowercased
  const gatewayId = (name: string) =>
    name.includes("/") ? name.replaceAll("/", ":") : name.toLowerCase();
  return new Map(instances.map(([, , , address, name]) => [gatewayId(name || address), address]));
}

export function Rpcs({ dim }: { dim: DimApp }) {
  const [rpcs, setRpcs] = useState<Rpc[]>([]);
  const [error, setError] = useState<Error | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [args, setArgs] = useState("{}");
  const [result, setResult] = useState<Result>(undefined);
  useEffect(() => {
    Promise.all([json<Modules>("../../gateways/dimos/active/modules"), rpcAddresses(dim)]).then(
      ([{ modules }, addresses]) => {
        // `rpc` (module.name) names one in the picker, `call` is what dim.call() takes
        const all = modules.flatMap(({ id, rpcs }) =>
          rpcs.map((rpc) => ({
            ...rpc,
            rpc: `${id}.${rpc.name}`,
            call: `${addresses.get(id)}.${rpc.name}`,
          }))
        );
        setRpcs(all);
        setChosen(all[0]?.rpc ?? null);
      },
      setError,
    );
  }, [dim]);
  const picked = rpcs.find(({ rpc }) => rpc === chosen);
  const call = () => {
    // inside then(): bad JSON in the args box shows as the result's error; an object is kwargs, an array positional
    Promise.resolve()
      .then(() => dim.call(picked!.call, JSON.parse(args || "{}")))
      .then((value) => setResult(value ?? null), setResult);
  };
  return (
    <Section
      title="8 · Call an RPC"
      note="`GET /gateways/dimos/active/modules` lists the running blueprint's modules and their RPCs (skills have skill: true); `dim.call('<address>.<method>', kwargs)` calls one over zenoh as modules call each other, at the address the run's `Coordinator.list_modules` gives (only when you click: an RPC can move the robot)"
    >
      <Row wrap>
        <Select
          value={chosen}
          onChange={setChosen}
          options={rpcs.map(({ rpc, skill }) => [rpc, skill ? `${rpc} (skill)` : rpc])}
          placeholder="no RPCs"
        />
        <TextInput value={args} onChange={setArgs} mono spellCheck={false} />
        <Button variant="primary" disabled={!picked} onClick={call}>Call</Button>
      </Row>
      <Text muted small>
        {error
          ? `✗ ${error.message}`
          : picked
          ? `${picked.doc || picked.rpc} (params: ${
            (picked.params ?? []).map(({ name }) => name).join(", ") || "none"
          })`
          : "no RPCs: nothing running"}
      </Text>
      <Output value={result} />
    </Section>
  );
}

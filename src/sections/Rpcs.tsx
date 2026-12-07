// 8: RPCs (dimos.yaml: @dimos-gateway GET /active/modules lists them, zenoh `dimos/rpc/**` calls them);
// listing is safe, calling only on a click
import { useEffect, useState } from "react";
import type { DimApp } from "../dim.ts";
import { json } from "../api.ts";
import { Button, Row, Select, Text, TextInput } from "../ui.ts";
import { Output, type Result, Section } from "./Section.tsx";

/** GET /gateways/dimos/active/modules: each running instance and its RPCs (skills have skill: true) */
interface Modules {
  modules: Module[];
}
interface Module {
  id: string;
  class: string;
  rpcs: { name: string; doc: string; params: { name: string }[] | null; skill: boolean | null }[];
}
type Rpc = Module["rpcs"][number] & { rpc: string; call: string };

/** A listed instance's name for dim.call(): the gateway's id `robot0:go2connection` is `robot0/go2connection`; an un-namespaced one's is its class. */
const instanceName = (module: Module) =>
  module.id.includes(":") ? module.id.replaceAll(":", "/") : module.class;

export function Rpcs({ dim }: { dim: DimApp }) {
  const [rpcs, setRpcs] = useState<Rpc[]>([]);
  const [error, setError] = useState<Error | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [args, setArgs] = useState("{}");
  const [result, setResult] = useState<Result>(undefined);
  useEffect(() => {
    json<Modules>("../../gateways/dimos/active/modules").then(
      ({ modules }) => {
        // `rpc` (module.name) names one in the picker, `call` is what dim.call() takes
        const all = modules.flatMap((module) =>
          module.rpcs.map((rpc) => ({
            ...rpc,
            rpc: `${module.id}.${rpc.name}`,
            call: `${instanceName(module)}.${rpc.name}`,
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
      note="`GET /gateways/dimos/active/modules` lists the running blueprint's modules and their RPCs (skills have skill: true); `dim.call('<instance name>.<method>', kwargs)` calls one over zenoh as modules call each other (only when you click: an RPC can move the robot)"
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

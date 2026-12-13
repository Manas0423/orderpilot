"use client";

import { useMemo, useRef, useState } from "react";
import { adjustInventory } from "@/app/actions/catalog";
import { SubmitButton } from "@/components/submit-button";

type Choice = { id: string; label: string; unit: string; productName: string; onHand: number };
type Line = { variantId: string; counted: string; kind: "predefined" | "custom"; code: string; text: string };

const reasonCodes = [
  ["count_correction", "Count correction"],
  ["damaged", "Damaged"],
  ["lost", "Lost"],
  ["found", "Found"],
] as const;

export function InventoryAdjustmentForm({ shopId, choices }: { shopId: string; choices: Choice[] }) {
  const idempotencyKey = useRef<HTMLInputElement>(null);
  const [lines, setLines] = useState<Line[]>([{ variantId: "", counted: "", kind: "predefined", code: "count_correction", text: "" }]);
  const items = useMemo(() => lines.filter((line) => line.variantId).map((line) => ({
    variant_id: line.variantId,
    counted_quantity: Number(line.counted),
    reason: line.kind === "predefined" ? { kind: line.kind, code: line.code } : { kind: line.kind, text: line.text },
  })), [lines]);
  function update(index: number, patch: Partial<Line>) {
    setLines((current) => current.map((line, i) => i === index ? { ...line, ...patch } : line));
  }

  function addLine() {
    setLines((current) => [...current, { variantId: "", counted: "", kind: "predefined", code: "count_correction", text: "" }]);
  }

  return (
    <form action={adjustInventory} className="adjustment-form" onSubmit={() => {
      if (idempotencyKey.current && !idempotencyKey.current.value) {
        idempotencyKey.current.value = globalThis.crypto.randomUUID();
      }
    }}>
      <input type="hidden" name="shop_id" value={shopId} />
      <input ref={idempotencyKey} type="hidden" name="idempotency_key" defaultValue="" />
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <p className="muted">Enter actual counted quantities. The database calculates the difference and commits every row together.</p>
      <div className="adjustment-lines">
        {lines.map((line, index) => {
          const chosenIds = new Set(lines.filter((_, i) => i !== index).map((other) => other.variantId));
          return (
            <div className="adjustment-line" key={index}>
              <label>Variant<select value={line.variantId} onChange={(event) => update(index, { variantId: event.target.value })} required>
                <option value="">Choose a variant</option>
                {choices.filter((choice) => !chosenIds.has(choice.id)).map((choice) => <option key={choice.id} value={choice.id}>{choice.productName} · {choice.label} (current {choice.onHand} {choice.unit})</option>)}
              </select></label>
              <label>Counted quantity<input type="number" min="0" step="0.001" value={line.counted} onChange={(event) => update(index, { counted: event.target.value })} required /></label>
              <label>Reason<select value={line.kind} onChange={(event) => update(index, { kind: event.target.value as Line["kind"] })}><option value="predefined">Predefined</option><option value="custom">Custom</option></select></label>
              {line.kind === "predefined" ? <label>Reason code<select value={line.code} onChange={(event) => update(index, { code: event.target.value })}>{reasonCodes.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label> : <label>Reason text<input value={line.text} onChange={(event) => update(index, { text: event.target.value })} required /></label>}
              {lines.length > 1 && <button className="remove-line" type="button" onClick={() => setLines((current) => current.filter((_, i) => i !== index))} aria-label="Remove adjustment row">×</button>}
            </div>
          );
        })}
      </div>
      <div className="form-actions"><button className="button button-secondary" type="button" onClick={addLine}>+ Add another item</button><SubmitButton className="button button-primary" disabled={items.length !== lines.length} pendingLabel="Saving…">Save counted stock</SubmitButton></div>
    </form>
  );
}

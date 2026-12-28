import { useEffect, useRef, useState } from "react";
import { ScanBarcode } from "lucide-react";
export function Camera({ onRead }: { onRead: (s: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [open, toggle] = useState(false);
  const [error, set] = useState("");
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") toggle(false);
    };
    window.addEventListener("keydown", close);
    let stop = () => {},
      done = false;
    import("@zxing/browser")
      .then(async (m) => {
        if (done) return;
        const ctl =
          await new m.BrowserMultiFormatReader().decodeFromVideoDevice(
            undefined,
            video.current!,
            (result) => {
              if (result && !done) {
                done = true;
                onRead(result.getText());
                toggle(false);
              }
            },
          );
        if (done) ctl.stop();
        stop = () => ctl.stop();
      })
      .catch(() => {
        if (done) return;
        set("Camera unavailable. Type the barcode.");
        toggle(false);
      });
    return () => {
      done = true;
      window.removeEventListener("keydown", close);
      stop();
    };
  }, [open]);
  return (
    <>
      <button
        aria-label={open ? "Stop scanning" : "Scan barcode"}
        aria-expanded={open}
        onClick={() => {
          set("");
          toggle(!open);
        }}
      >
        <ScanBarcode />
      </button>
      {open && <video ref={video} style={{ width: 180 }} />}
      <span role="status">
        {error || (open ? "Scanning barcode. Press Escape to stop." : "")}
      </span>
    </>
  );
}
function csvRows(source: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    field = "",
    quoted = false,
    closed = false;
  for (let i = 0; i <= source.length; i++) {
    const c = source[i] ?? "\n";
    if (quoted) {
      if (c !== '"') field += c;
      else if (source[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === "," || c === "\r" || c === "\n") {
      row.push(field);
      field = "";
      closed = false;
      if (c !== ",") {
        if (row.length > 1 || row[0].trim()) rows.push(row);
        row = [];
      }
    } else if (c === '"' && !field && !closed) quoted = true;
    else if (closed || c === '"') throw Error("Invalid CSV quotes");
    else field += c;
  }
  if (quoted) throw Error("Unclosed CSV quotes");
  return rows;
}
export function Import({ submit }: { submit: (row: any) => Promise<any> }) {
  const [running, run] = useState(false);
  const [status, set] = useState("");
  return (
    <details>
      <summary>Import Excel or CSV</summary>
      <p>
        Use columns sku, name, category, qty, price, cost, tax in that order.
        Prices in rupees. Quantities add to existing stock. Up to 50 rows.
      </p>
      <p>
        Use unique SKUs, whole quantities (0–10,000) and whole tax percentages
        (0–100). Price and cost must be at most ₹100,000 with up to two
        decimals. Price must be positive.
      </p>
      <a
        download="inventory-template.csv"
        href={
          "data:text/csv;charset=utf-8," +
          encodeURIComponent("sku,name,category,qty,price,cost,tax\r\n")
        }
      >
        Download CSV template
      </a>
      <input
        type="file"
        disabled={running}
        aria-label="Stock spreadsheet"
        accept=".xlsx,.csv"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file || running) return;
          e.target.value = "";
          run(true);
          set("");
          let count = 0;
          try {
            if (file.size > 1000000) throw Error("Maximum file size 1 MB");
            const rows: any[][] = [];
            if (/\.csv$/i.test(file.name)) {
              for (const row of csvRows(
                (await file.text()).replace(/^\uFEFF/, ""),
              ))
                rows.push(row);
            } else {
              const { Workbook } = await import("exceljs");
              const book = new Workbook();
              await book.xlsx.load(await file.arrayBuffer());
              book.worksheets[0].eachRow((r) =>
                rows.push((r.values as any[]).slice(1)),
              );
            }
            if (
              rows
                .shift()
                ?.map((x) => String(x).trim())
                .join(",") !== "sku,name,category,qty,price,cost,tax" ||
              rows.length > 50
            )
              throw Error("Check header and row limit");
            if (!rows.length) throw Error("Add at least one product");
            const seen = new Map<string, number>();
            for (const [index, row] of rows.entries()) {
              const [sku, name, category, qty, price, cost, tax] = row;
              const key = String(sku).trim();
              if (seen.has(key))
                throw Error(
                  "Duplicate SKU in rows " +
                    seen.get(key) +
                    " and " +
                    (index + 2),
                );
              seen.set(key, index + 2);
              for (const amount of [price, cost]) {
                if (!/^\d+(\.\d{1,2}0*)?$/.test(String(amount).trim()))
                  throw Error(
                    "Use rupees with up to two decimals in row " + (index + 2),
                  );
              }
              const validText = (v: unknown, max: number) =>
                typeof v === "string" &&
                v.trim().length > 0 &&
                v.trim().length <= max;
              const numeric = (v: unknown) =>
                typeof v === "number"
                  ? Number.isFinite(v)
                  : typeof v === "string" && /^\d+(\.\d+)?$/.test(v.trim());
              if (
                row.length !== 7 ||
                !validText(String(sku ?? ""), 32) ||
                !["string", "number"].includes(typeof sku) ||
                !validText(name, 100) ||
                !validText(category, 40) ||
                ![qty, price, cost, tax].every(numeric) ||
                !Number.isInteger(+qty) ||
                +qty < 0 ||
                +qty > 10000 ||
                !Number.isInteger(+tax) ||
                +tax < 0 ||
                +tax > 100 ||
                +price < 0.01 ||
                +price > 100000 ||
                +cost < 0 ||
                +cost > 100000
              )
                throw Error(
                  "Check product or numeric limits in row " + (index + 2),
                );
            }
            if (!confirm("Add stock from " + rows.length + " rows?")) return;
            for (const [sku, name, category, qty, price, cost, tax] of rows) {
              if (
                sku == null ||
                !name ||
                !category ||
                !(await submit({
                  sku: String(sku).trim(),
                  name,
                  category,
                  qty: +qty,
                  price: Math.round(price * 100),
                  cost: Math.round(cost * 100),
                  tax: +tax,
                }))
              )
                throw Error("Check row " + (count + 2));
              set(++count + " of " + rows.length + " rows applied");
            }
          } catch (e: any) {
            set(
              count +
                " rows applied. " +
                e.message +
                (count
                  ? " Check stock before retrying. Remove the first " +
                    count +
                    " applied data rows from your file."
                  : ""),
            );
          } finally {
            run(false);
          }
        }}
      />
      <p role="status">{status}</p>
    </details>
  );
}
export function Nearby({
  stores,
  choose,
}: {
  stores: { id: number; name: string }[];
  choose: (b: number) => void;
}) {
  const [note, set] = useState("");
  return (
    <>
      <button
        onClick={() => {
          set("");
          if (!navigator.geolocation)
            return set("Location unsupported. Select a store manually.");
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const coords = [
                [0, 0],
                [18.65, 73.76],
                [18.66, 73.77],
                [18.65, 73.74],
                [18.62, 73.8],
                [18.6, 73.76],
              ];
              const distance = (id: number) =>
                Math.hypot(
                  coords[id][0] - pos.coords.latitude,
                  (coords[id][1] - pos.coords.longitude) * 0.947,
                ) * 111;
              const s = stores
                .filter((s) => coords[s.id])
                .sort((a, b) => distance(a.id) - distance(b.id))[0];
              if (!s)
                return set("No mapped demo shops. Select a store manually.");
              if (
                confirm(
                  "Switch to " +
                    s.name +
                    " (~" +
                    distance(s.id).toFixed(1) +
                    " km)? This clears your cart.",
                )
              )
                choose(s.id);
            },
            () => set("Location unavailable. Select a store manually."),
            { timeout: 15000 },
          );
        }}
      >
        Find nearest demo shop
      </button>
      <span role="status">{note}</span>
    </>
  );
}

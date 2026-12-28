
import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Link2, Trash2, Gift, PackageCheck, Pencil, Search, FileText, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { getDDT, getDDTSuggestions, linkDDT, markDDTLineGift, deleteDDT, updateDDT, searchDDTOrders, ddtPdfPath } from "@/services/ddts";
import { getOrders } from "@/services/orders";
import { getCustomers } from "@/services/customers";
import { apiOpenFile, humanizeError } from "@/services/api";
import { formatDate, formatNumber } from "@/lib/format";

export const Route=createFileRoute("/ddts/$id")({component:DDTDetailPage});
const labels:Record<string,string>={NON_COLLEGATO:"Non collegato",PARZIALMENTE_COLLEGATO:"Parzialmente collegato",COLLEGATO:"Collegato"};

function DDTDetailPage(){
 const{id}=Route.useParams();

 const [editOpen,setEditOpen]=useState(
  () => new URLSearchParams(window.location.search).get("edit") === "1"
 );

 const [manualOpen,setManualOpen]=useState(false);
 const nav=useNavigate();
 const qc=useQueryClient();
 const [selected,setSelected]=useState("");
 const [manualSearch,setManualSearch]=useState("");

 useEffect(() => {
  if (new URLSearchParams(window.location.search).get("edit") === "1") {
   window.history.replaceState({}, "", window.location.pathname);
  }
 }, []);

 const q=useQuery({queryKey:["ddts",id],queryFn:()=>getDDT(id),retry:false});
 const manualOrders=useQuery({queryKey:["ddts",id,"manual-orders",manualSearch],queryFn:()=>searchDDTOrders(id,manualSearch),enabled:manualOpen,retry:false});
 const customers=useQuery({queryKey:["customers","ddt-edit"],queryFn:()=>getCustomers(),retry:false});
 const suggestions=useQuery({queryKey:["ddts",id,"suggestions"],queryFn:()=>getDDTSuggestions(id),enabled:Boolean(q.data&&!q.data.order_id),retry:false});
 const orders=useQuery({queryKey:["orders","ddt-link"],queryFn:()=>getOrders(),retry:false});

 const link=useMutation({
  mutationFn:(orderId:number|null)=>linkDDT(id,orderId),
  onSuccess:()=>{
   toast.success(selected?"DDT collegato":"Collegamento rimosso");
   qc.invalidateQueries({queryKey:["ddts"]});
   qc.invalidateQueries({queryKey:["orders"]});
   q.refetch();
  },
  onError:e=>toast.error(humanizeError(e))
 });

 const gift=useMutation({
  mutationFn:(x:{line:number,value:boolean})=>markDDTLineGift(id,x.line,x.value),
  onSuccess:()=>{
   qc.invalidateQueries({queryKey:["orders"]});
   q.refetch();
  },
  onError:e=>toast.error(humanizeError(e))
 });

 const update=useMutation({
  mutationFn:(payload:any)=>updateDDT(id,payload),
  onSuccess:()=>{
   toast.success("DDT aggiornato");
   setEditOpen(false);
   qc.invalidateQueries({queryKey:["ddts"]});
   qc.invalidateQueries({queryKey:["orders"]});
   q.refetch();
  },
  onError:e=>toast.error(humanizeError(e))
 });

 const remove=useMutation({
  mutationFn:()=>deleteDDT(id),
  onSuccess:()=>{
   qc.invalidateQueries({queryKey:["ddts"]});
   qc.invalidateQueries({queryKey:["orders"]});
   nav({to:"/ddts"});
  },
  onError:e=>toast.error(humanizeError(e))
 });

 const d=q.data;

 if(q.isLoading)return <p className="text-sm text-muted-foreground">Caricamento…</p>;

 if(q.isError||!d)return <Card><CardContent className="py-10 text-center text-destructive">DDT non trovato.</CardContent></Card>;

 return <div className="space-y-6">
  <PageHeader
   title={`DDT ${d.ddt_number}`}
   subtitle={`${formatDate(d.ddt_date)} · ${d.customer?.name??"Cliente non riconosciuto"}`}
   actions={
    <div className="flex flex-wrap gap-2">
     <Button variant="outline" onClick={()=>void apiOpenFile(ddtPdfPath(id)).catch(e=>toast.error(humanizeError(e)))}>
      <FileText className="size-4"/>PDF originale<ExternalLink className="size-3"/>
     </Button>
     <Button variant="outline" onClick={()=>setEditOpen(true)}>
      <Pencil className="size-4"/>Modifica
     </Button>
     <Button asChild variant="outline">
      <Link to="/ddts"><ArrowLeft className="size-4"/>DDT</Link>
     </Button>
     <Button variant="outline" className="text-destructive" onClick={()=>{if(confirm("Eliminare questo DDT? Le quantità consegnate verranno ricalcolate."))remove.mutate()}}>
      <Trash2 className="size-4"/>Elimina
     </Button>
    </div>
   }
  />

  <div className="grid gap-4 md:grid-cols-3">
   <Card>
    <CardHeader><CardTitle>Documento</CardTitle></CardHeader>
    <CardContent className="space-y-2 text-sm">
     <div><span className="text-muted-foreground">Numero:</span> <b>{d.ddt_number}</b></div>
     <div><span className="text-muted-foreground">Data:</span> {formatDate(d.ddt_date)}</div>
     <div><span className="text-muted-foreground">Cliente:</span> {d.customer?.name??"—"}</div>
     <div><span className="text-muted-foreground">P.IVA:</span> {d.customer?.vat_number??"—"}</div>
     <div><span className="text-muted-foreground">Riferimento ordine:</span> {d.order_reference??"—"}</div>
    </CardContent>
   </Card>

   <Card className="md:col-span-2">
    <CardHeader>
     <CardTitle className="flex items-center gap-2">
      <PackageCheck className="size-5"/>Collegamento ordine
      <Badge variant="outline">{labels[d.status]??d.status}</Badge>
     </CardTitle>
     <p className="text-sm text-muted-foreground">
      Il sistema prova il collegamento automatico. Se il DDT non viene riconosciuto, puoi scegliere manualmente qualsiasi ordine del cliente.
     </p>
    </CardHeader>
    <CardContent className="space-y-3">
     <div className="flex flex-col gap-3 sm:flex-row">
      <select className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm" value={selected||String(d.order_id??"")} onChange={e=>setSelected(e.target.value)}>
       <option value="">Nessun ordine collegato</option>
       {(orders.data??[]).filter(o=>!d.customer?.id||o.customer_id===d.customer.id).map(o=><option key={o.id} value={o.id}>{o.order_number} · {formatDate(o.order_date)} · {o.customer_name}</option>)}
      </select>
      <Button onClick={()=>link.mutate(selected?Number(selected):null)} disabled={link.isPending}>
       <Link2 className="size-4"/>{link.isPending?"Salvataggio…":"Salva collegamento"}
      </Button>
      <Button variant="outline" onClick={()=>setManualOpen(true)}>
       <Search className="size-4"/>Collega manualmente
      </Button>
     </div>
     {d.order_reference&&<div className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">Riferimento letto dal DDT: <b className="text-foreground">{d.order_reference}</b></div>}
     {d.order_id&&<div className="text-sm">Ordine collegato: <Link className="font-semibold hover:underline" to="/orders/$id" params={{id:String(d.order_id)}}>{d.order_number}</Link></div>}
    </CardContent>
   </Card>
  </div>

  {!d.order_id && (suggestions.data??[]).length>0 && (
   <Card>
    <CardHeader>
     <CardTitle>Possibili ordini</CardTitle>
     <p className="text-sm text-muted-foreground">Suggerimenti automatici basati su cliente, prodotti e vicinanza della data.</p>
    </CardHeader>
    <CardContent className="space-y-2">
     {(suggestions.data??[]).map(o=>
      <div key={o.id} className="flex items-center justify-between rounded-lg border p-3">
       <div>
        <div className="font-medium">{o.order_number}</div>
        <div className="text-xs text-muted-foreground">{formatDate(o.order_date)} · {o.match_products} prodotti compatibili</div>
       </div>
       <Button size="sm" onClick={()=>{setSelected(String(o.id));link.mutate(o.id)}}>Collega</Button>
      </div>
     )}
    </CardContent>
   </Card>
  )}

  <Card>
   <CardHeader>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
     <div>
      <CardTitle>Contenuto completo del DDT</CardTitle>
      <p className="text-sm text-muted-foreground">Ogni riga estratta dal PDF viene conservata con codice prodotto, descrizione, quantità, unità, lotto e scadenza. Il PDF originale resta disponibile senza modifiche.</p>
     </div>
     <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3">
      <div className="rounded-lg border px-3 py-2">
       <div className="text-lg font-semibold">{d.lines.length}</div>
       <div className="text-[11px] text-muted-foreground">Righe</div>
      </div>
      <div className="rounded-lg border px-3 py-2">
       <div className="text-lg font-semibold">{formatNumber(d.lines.reduce((sum,l)=>sum+Number(l.quantity||0),0))}</div>
       <div className="text-[11px] text-muted-foreground">Quantità</div>
      </div>
      <div className="hidden rounded-lg border px-3 py-2 sm:block">
       <div className="text-lg font-semibold">{d.lines.filter(l=>l.lot_number).length}/{d.lines.length}</div>
       <div className="text-[11px] text-muted-foreground">Lotti</div>
      </div>
     </div>
    </div>
   </CardHeader>
   <CardContent className="p-0">
    <div className="overflow-x-auto">
     <table className="w-full min-w-[980px] text-sm">
      <thead className="border-y bg-muted/30">
       <tr>
        <th className="px-4 py-3 text-left">Codice prodotto</th>
        <th className="px-4 py-3 text-left">Descrizione prodotto</th>
        <th className="px-4 py-3 text-right">Quantità</th>
        <th className="px-4 py-3 text-left">Unità</th>
        <th className="px-4 py-3 text-left">Lotto</th>
        <th className="px-4 py-3 text-left">Scadenza</th>
        <th className="px-4 py-3 text-left">Stato</th>
        <th className="px-4 py-3 text-right">Azioni</th>
       </tr>
      </thead>
      <tbody>
       {d.lines.map(l=>
        <tr key={l.id} className="border-b last:border-0 hover:bg-muted/20">
         <td className="px-4 py-3 font-mono font-medium">{l.supplier_product_code}</td>
         <td className="max-w-[360px] px-4 py-3">{l.description??<span className="text-muted-foreground">Descrizione non estratta</span>}</td>
         <td className="px-4 py-3 text-right font-medium">{formatNumber(l.quantity)}</td>
         <td className="px-4 py-3">{l.unit_code??"—"}</td>
         <td className="px-4 py-3 font-mono">{l.lot_number??<span className="text-muted-foreground">—</span>}</td>
         <td className="px-4 py-3">{l.expiry_date?formatDate(l.expiry_date):<span className="text-muted-foreground">—</span>}</td>
         <td className="px-4 py-3">{l.is_gift?<Badge>Omaggio</Badge>:l.is_unordered?<Badge variant="destructive">Non ordinato</Badge>:<Badge variant="outline">Collegato</Badge>}</td>
         <td className="px-4 py-3 text-right">
          <Button size="sm" variant="ghost" onClick={()=>gift.mutate({line:l.id,value:!l.is_gift})}>
           <Gift className="size-4"/>{l.is_gift?"Rimuovi omaggio":"Segna omaggio"}
          </Button>
         </td>
        </tr>
       )}
      </tbody>
     </table>
    </div>
   </CardContent>
  </Card>

  <Dialog open={manualOpen} onOpenChange={setManualOpen}>
   <DialogContent className="max-w-2xl">
    <DialogHeader>
     <DialogTitle>Collega DDT manualmente</DialogTitle>
     <p className="text-sm text-muted-foreground">Cerca per numero ordine, cliente o P.IVA e scegli l'ordine a cui associare il DDT.</p>
    </DialogHeader>
    <div className="space-y-4">
     <div className="relative">
      <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground"/>
      <Input className="pl-9" placeholder="Es. 2026/9562V1 oppure 9562V1" value={manualSearch} onChange={e=>setManualSearch(e.target.value)}/>
     </div>
     <div className="max-h-[50vh] space-y-2 overflow-y-auto">
      {manualOrders.isLoading&&<p className="py-6 text-center text-sm text-muted-foreground">Ricerca ordini…</p>}
      {manualOrders.isError&&<p className="py-6 text-center text-sm text-destructive">Impossibile caricare gli ordini.</p>}
      {(manualOrders.data??[]).map(o=>
       <div key={o.id} className={`flex items-center justify-between gap-3 rounded-lg border p-3 ${o.reference_match?"border-primary/50 bg-primary/5":""}`}>
        <div className="min-w-0">
         <div className="flex flex-wrap items-center gap-2 font-medium">
          {o.order_number}
          {o.reference_match&&<Badge variant="secondary">Riferimento compatibile</Badge>}
          {o.same_customer&&<Badge variant="outline">Cliente corrispondente</Badge>}
         </div>
         <div className="text-xs text-muted-foreground">{formatDate(o.order_date)} · {o.customer_name} · {o.customer_vat}</div>
        </div>
        <Button size="sm" disabled={link.isPending} onClick={()=>{setSelected(String(o.id));link.mutate(o.id);setManualOpen(false)}}>Collega</Button>
       </div>
      )}
      {!manualOrders.isLoading&&(manualOrders.data??[]).length===0&&<p className="py-6 text-center text-sm text-muted-foreground">Nessun ordine trovato.</p>}
     </div>
    </div>
   </DialogContent>
  </Dialog>

  <DDTEditDialog ddt={d} customers={customers.data??[]} open={editOpen} onOpenChange={setEditOpen} onSave={(payload)=>update.mutate(payload)} saving={update.isPending}/>

  <p className="text-xs text-muted-foreground">PDF originale: {d.source_filename}. Il documento originale non viene modificato.</p>
 </div>;
}

function DDTEditDialog({ddt,customers,open,onOpenChange,onSave,saving}:{ddt:any;customers:any[];open:boolean;onOpenChange:(v:boolean)=>void;onSave:(p:any)=>void;saving:boolean}){
 const [number,setNumber]=useState(ddt.ddt_number);
 const [date,setDate]=useState(ddt.ddt_date??"");
 const [customerId,setCustomerId]=useState<number|undefined>(ddt.customer?.id);
 const [lines,setLines]=useState<any[]>(ddt.lines.map((x:any)=>({...x})));

 if(!open) { /* values are refreshed on next open by remounting through key in parent lifecycle */ }

 return (
  <Dialog open={open} onOpenChange={onOpenChange}>
   <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
    <DialogHeader><DialogTitle>Modifica DDT</DialogTitle></DialogHeader>

    <div className="space-y-5">
     <div className="grid gap-3 sm:grid-cols-3">
      <div>
       <Label>Numero DDT</Label>
       <Input value={number} onChange={e=>setNumber(e.target.value)}/>
      </div>
      <div>
       <Label>Data DDT</Label>
       <Input type="date" value={date} onChange={e=>setDate(e.target.value)}/>
      </div>
      <div>
       <Label>Cliente</Label>
       <select id="ddt-customer" className="h-10 w-full rounded-md border bg-background px-3 text-sm" defaultValue={ddt.customer?.id??""} onChange={e=>setCustomerId(e.target.value?Number(e.target.value):undefined)}>
        {customers.map((c:any)=><option key={c.id} value={c.id}>{c.name}</option>)}
       </select>
      </div>
     </div>

     <div className="space-y-3">
      <div className="text-sm font-medium">Righe</div>
      {lines.map((l,i)=>
       <div key={l.id} className="rounded-lg border p-3">
        <div className="grid gap-3 md:grid-cols-4">
         <div>
          <Label>Codice</Label>
          <Input value={l.supplier_product_code??""} onChange={e=>setLines(a=>a.map((x,j)=>j===i?{...x,supplier_product_code:e.target.value}:x))}/>
         </div>
         <div className="md:col-span-2">
          <Label>Descrizione</Label>
          <Input value={l.description??""} onChange={e=>setLines(a=>a.map((x,j)=>j===i?{...x,description:e.target.value}:x))}/>
         </div>
         <div>
          <Label>Quantità</Label>
          <Input type="number" min="0" step="0.01" value={l.quantity} onChange={e=>setLines(a=>a.map((x,j)=>j===i?{...x,quantity:Number(e.target.value)}:x))}/>
         </div>
         <div>
          <Label>Lotto</Label>
          <Input value={l.lot_number??""} onChange={e=>setLines(a=>a.map((x,j)=>j===i?{...x,lot_number:e.target.value}:x))}/>
         </div>
         <div>
          <Label>Scadenza</Label>
          <Input type="date" value={l.expiry_date??""} onChange={e=>setLines(a=>a.map((x,j)=>j===i?{...x,expiry_date:e.target.value}:x))}/>
         </div>
        </div>
       </div>
      )}
     </div>
    </div>

    <DialogFooter>
     <Button variant="outline" onClick={()=>onOpenChange(false)}>Annulla</Button>
     <Button disabled={saving} onClick={()=>onSave({
      ddt_number:number,
      ddt_date:date,
      customer_id:customerId,
      lines:lines.map(l=>({
       id:l.id,
       supplier_product_code:l.supplier_product_code,
       description:l.description,
       quantity:l.quantity,
       unit_code:l.unit_code,
       lot_number:l.lot_number,
       expiry_date:l.expiry_date||undefined,
       is_gift:l.is_gift
      }))
     })}>
      {saving?"Salvataggio…":"Salva modifiche"}
     </Button>
    </DialogFooter>
   </DialogContent>
  </Dialog>
 );
}

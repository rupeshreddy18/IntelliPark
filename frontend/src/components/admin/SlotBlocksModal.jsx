import { useState, useEffect } from "react";
import { FiX } from "react-icons/fi";
import { parkingAPI } from "../../services/api";
import { getTodayDate } from "../../utils/helpers";
import { useAuth } from "../../context/AuthContext";
export default function SlotBlocksModal({ slot, onClose, onChange }) {
  const {isDemo}=useAuth();
  const [blocks,setBlocks]=useState([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [mode,setMode]=useState("scheduled");
  const [date,setDate]=useState(getTodayDate);
  const [startTime,setStartTime]=useState("");
  const [endTime,setEndTime]=useState("");
  const refresh=async()=>{setLoading(true);setError("");try{const r=await parkingAPI.getBlocks(slot._id);setBlocks(r.data.blocks);}catch(e){setError(e.message||"Could not load blocks.");}finally{setLoading(false);}};
  useEffect(()=>{refresh()},[slot._id]);
  const submit=async e=>{e.preventDefault();setBusy(true);setError("");try{await parkingAPI.createBlock(slot._id,{mode,date,startTime,endTime});await refresh();await onChange();}catch(e){setError(e.message||"Could not block slot.");}finally{setBusy(false);}};
  const unblock=async id=>{setBusy(true);setError("");try{await parkingAPI.removeBlock(slot._id,id);await refresh();await onChange();}catch(e){setError(e.message||"Could not unblock slot.");}finally{setBusy(false);}};
  return <div className="modal-overlay" onClick={busy?undefined:onClose}>
    <div className="modal slot-block-modal" role="dialog" aria-modal="true" aria-label={"Manage blocks for "+slot.slotNumber} onClick={e=>e.stopPropagation()}>
      <div className="modal-header"><h2>Manage blocks · {slot.slotNumber}</h2><button type="button" className="modal-close" disabled={busy} onClick={onClose} aria-label="Close"><FiX/></button></div>
      {isDemo&&<p className="overstay-policy-note">Blocks you add affect only your demo session. Facility blocks are read-only.</p>}
      {error&&<div className="alert alert-error" role="alert">{error}</div>}
      <div className="slot-block-list">
        <h3>Current and upcoming blocks</h3>
        {loading?<p>Loading...</p>:blocks.length?blocks.map(b=><div className="slot-block-item" key={b._id}><div><strong>{b.startLabel}</strong><span>{b.endLabel ? "Until "+b.endLabel : "Until unblocked"}{!b.canManage?" · Read-only":""}</span></div>{b.canManage&&<button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>unblock(b._id)}>Unblock</button>}</div>):<p>No scheduled blocks.</p>}
      </div>
      <form onSubmit={submit}>
        <div className="form-group"><label className="form-label" htmlFor="block-mode">Block type</label><select id="block-mode" className="form-select" value={mode} onChange={e=>setMode(e.target.value)} disabled={busy}><option value="scheduled">Scheduled time</option><option value="now">Block now until unblocked</option></select></div>
        {mode==="scheduled"&&<>
          <div className="form-group"><label className="form-label" htmlFor="block-date">Date</label><input id="block-date" type="date" className="form-input" min={getTodayDate()} value={date} onChange={e=>setDate(e.target.value)} required disabled={busy}/></div>
          <div className="form-row"><div className="form-group"><label className="form-label" htmlFor="block-start">From</label><input id="block-start" type="time" className="form-input" value={startTime} onChange={e=>setStartTime(e.target.value)} required disabled={busy}/></div><div className="form-group"><label className="form-label" htmlFor="block-end">Until{startTime&&endTime&&endTime<=startTime?" (next day)":""}</label><input id="block-end" type="time" className="form-input" value={endTime} onChange={e=>setEndTime(e.target.value)} required disabled={busy}/></div></div>
        </>}
        <p className="overstay-policy-note">A block cannot overlap a confirmed reservation. Scheduled blocks end automatically.</p>
        <div className="modal-actions"><button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>Close</button><button type="submit" className="btn btn-primary" disabled={busy||loading}>{busy?"Saving...":"Block slot"}</button></div>
      </form>
    </div>
  </div>;
}

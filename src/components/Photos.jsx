import { useEffect, useRef, useState } from 'react'
import DrawingViewer from './DrawingViewer'
import NotesBox from './NotesBox'
import { getConfig } from '../utils/PlanStore'
import { addPhotos, bySession, byTime, noteOn, picture, removePhoto, syncPhotos, watchPhotos } from '../utils/photos'
import './photos.css'

const token = () => getConfig().token
export function usePhotos() {
  const [state,set] = useState({photos:[],waiting:0,problem:'',ready:false})
  useEffect(() => watchPhotos(set), [])
  return state
}
export function usePhotoSync() {
  useEffect(() => {
    const go = () => { if (!document.hidden) syncPhotos(token()) }
    go()
    window.addEventListener('online',go); window.addEventListener('focus',go)
    return () => { window.removeEventListener('online',go); window.removeEventListener('focus',go) }
  }, [])
}

function Thumb({photo, onOpen}) {
  const [src,show] = useState(''), [failed,fail] = useState(false), box = useRef(null)
  useEffect(() => {
    let on = true
    // Only fetch what is about to be seen.
    const watch = new IntersectionObserver(([x]) => { if (!x.isIntersecting) return; watch.disconnect(); picture(photo.id,'small',token()).then(s => on && show(s),() => on && fail(true)) },{rootMargin:'300px'})
    watch.observe(box.current)
    return () => { on = false; watch.disconnect() }
  }, [photo.id])
  const label = [photo.note,photo.job,photo.session].find(Boolean) || 'Photo'
  return <button ref={box} className="photo-thumb" aria-label={'Open photo: '+label+(photo.waiting ? ', waiting to back up' : '')} onClick={onOpen}>
    {src ? <img src={src} alt=""/> : <span>{failed ? 'Needs a connection' : ''}</span>}
    {photo.waiting && <i aria-hidden="true">Waiting</i>}</button>
}

function PhotoViewer({photo, onClose}) {
  const [full,show] = useState(null), [error,fail] = useState(''), [sure,ask] = useState(false)
  useEffect(() => {
    let on = true
    picture(photo.id,'full',token()).then(src => { const img = new Image(); img.onload = () => on && show({src,width:img.naturalWidth,height:img.naturalHeight}); img.src = src },
      () => on && fail('This photo is not on this device yet. Connect to load it.'))
    return () => { on = false }
  }, [photo.id])
  const when = new Date(photo.taken).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
  return <DrawingViewer image={full || {src:'',width:400,height:300}} title={[photo.session || 'Build photo',photo.job,when].filter(Boolean).join(', ')} onClose={onClose}>
    <div className="photo-details">
      {error && <p role="alert">{error}</p>}
      <NotesBox aria-label="Photo note" rows={2} placeholder="Add a note, such as which plug this is" value={photo.note} onSave={note => noteOn(photo,note.slice(0,2000),token())}/>
      {sure ? <div className="photo-sure"><span>Delete from every device?</span><button onClick={()=>ask(false)}>Keep</button><button className="photo-delete" onClick={()=>{removePhoto(photo,token());onClose()}}>Delete</button></div>
        : <button onClick={()=>ask(true)}>Delete photo</button>}
    </div>
  </DrawingViewer>
}

export function PhotoAdd({session, job, children = 'Add photos'}) {
  const [busy,work] = useState(false), [failed,fail] = useState(0)
  return <><label className={'photo-add'+(busy ? ' busy' : '')}>
    <input type="file" accept="image/*" multiple disabled={busy} onChange={async e => {
      const files = [...e.target.files]
      e.target.value = ''
      if (!files.length) return
      work(true); fail(0)
      fail(await addPhotos(files,{session,job},token()).catch(() => files.length)); work(false)
    }}/>{busy ? 'Saving…' : children}</label>
    {failed>0 && <p role="alert">{failed===1 ? 'One photo' : failed+' photos'} could not be read or saved. Check that this device has free space, then try again.</p>}</>
}

function Grid({photos}) {
  const [open,show] = useState(null), photo = photos.find(p => p.id===open)
  return <>{photos.length>0 && <div className="photo-grid">{photos.map(p => <Thumb key={p.id} photo={p} onOpen={()=>show(p.id)}/>)}</div>}
    {photo && <PhotoViewer key={photo.id} photo={photo} onClose={()=>show(null)}/>}</>
}

// The photos of one session, with a way to add more.
export function SessionPhotos({session, job, children}) {
  const {photos} = usePhotos(), short = session.split(' · ')[0]
  return <div className="photo-strip"><Grid photos={photos.filter(p => p.session.split(' · ')[0]===short).sort((a,b) => byTime(b,a))}/>
    <PhotoAdd session={session} job={job}>{children}</PhotoAdd></div>
}

export default function Photos({titles}) {
  const {photos, waiting, problem, ready} = usePhotos(), [session,choose] = useState('')
  const groups = bySession(photos,titles)
  return <div className="photos">
    <h2>Build photos</h2>
    <p>{!photos.length ? 'Photograph plugs and wiring before the trim goes back on. Photos sync to your other devices and your private backup.' : photos.length+(photos.length===1 ? ' photo' : ' photos')+(waiting ? ', '+waiting+' waiting to back up' : ', all backed up')+'.'}</p>
    {problem && <p className="ag-note" role="status">{problem}</p>}
    {ready && <div className="photo-new"><label>Session<select value={session} onChange={e=>choose(e.target.value)}><option value="">Not for a session</option>{titles.map(t => <option key={t}>{t}</option>)}</select></label>
      <PhotoAdd session={session} job=""/></div>}
    {groups.map(g => <section key={g.title}><h3>{g.title}</h3><Grid photos={g.photos}/></section>)}
  </div>
}

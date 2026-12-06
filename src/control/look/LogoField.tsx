import { useRef, useState } from 'react';
import { Btn } from '../ui/ui.tsx';
import { savePatch, trackSave } from '../save.ts';
import { logoUrl } from '../../theme/look.ts';
import { IMAGE_ACCEPT, removeBrand, uploadBrand } from './upload.ts';

const FAILED = 'Das Bild wurde nicht angenommen. Erlaubt sind PNG, JPG und WebP.';

// Optional logo: a dashed drop zone with "Bild wählen". The file is stored in public/brand/logo/, its name in __global__.logo.
export default function LogoField({ file }: { file: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setNotice('');
    try {
      const name = await trackSave(uploadBrand('logo', f));
      await savePatch('__global__', 'logo', { file: name }, false);
    } catch (e) { setNotice(FAILED); }
  };
  const remove = async () => {
    setNotice('');
    try {
      await trackSave(removeBrand('logo'));
      await savePatch('__global__', 'logo', { file: '' }, false);
    } catch (e) { setNotice('Das Logo konnte nicht entfernt werden.'); }
  };

  return (
    <div className="lbl">
      <span>Logo <span className="opt-note">(optional)</span></span>
      <div className="dropzone"
           onDragOver={(e) => e.preventDefault()}
           onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
        {file && <img className="logo-thumb" src={logoUrl(file)} alt="Dein Logo" />}
        <Btn onClick={() => input.current?.click()}>{file ? 'Anderes Bild wählen' : 'Bild wählen'}</Btn>
        {file && <Btn variant="g" onClick={remove}>Entfernen</Btn>}
        <span className="hint">PNG, JPG oder WebP, quadratisch am besten. Ohne Logo zeigen Starting und Ending nur die Ringe.</span>
        <input ref={input} type="file" accept={IMAGE_ACCEPT} hidden aria-label="Logo-Datei" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {notice && <span role="alert" className="hint warn">{notice}</span>}
    </div>
  );
}

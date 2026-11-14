import { useEffect, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { getFirebaseClients } from '../firebase/client';
import { key } from '../game';
import type { PublicQuestion } from '../shared/types';

/** Picture for the question on screen: the host's uploaded image (matched by question id), else a pasted https link. */
export function useQuestionImage(sessionId: string, q: PublicQuestion | null): string | undefined {
  const [uploaded, setUploaded] = useState<{ questionId: string; data: string } | null>(null);
  useEffect(() => {
    try { return onValue(ref(getFirebaseClients().db, `questionImages/${key(sessionId)}`), s => setUploaded(s.val()), () => setUploaded(null)); } catch { return undefined; }
  }, [sessionId]);
  if (!q) return undefined;
  return uploaded && uploaded.questionId === q.id ? uploaded.data : q.imageUrl;
}

import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

export async function recordAdminLog(params: {
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  adminEmail: string;
  adminUid: string;
}): Promise<void> {
  try {
    await addDoc(collection(db, 'admin_logs'), {
      action: params.action.slice(0, 80),
      entityType: params.entityType.slice(0, 50),
      entityId: params.entityId.slice(0, 128),
      details: params.details.slice(0, 500),
      adminEmail: params.adminEmail.slice(0, 150),
      adminUid: params.adminUid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Admin audit log skipped:', err);
  }
}

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

import type { DrivePdfFile } from '../types';

export async function listDrivePdfs(
  accessToken: string,
  searchQuery = ''
): Promise<DrivePdfFile[]> {
  const escaped = searchQuery.trim().replace(/'/g, "\\'");
  const qParts = ["mimeType='application/pdf'", 'trashed=false'];
  if (escaped) {
    qParts.push(`name contains '${escaped}'`);
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields: 'files(id,name,size,modifiedTime)',
    pageSize: '40',
    orderBy: 'modifiedTime desc',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    const err = new Error('Google Drive session expired. Please sign in again.');
    (err as Error & { status?: number }).status = 401;
    throw err;
  }

  if (!res.ok) {
    throw new Error(`Could not list Google Drive PDFs (${res.status}).`);
  }

  const data = (await res.json()) as { files?: DrivePdfFile[] };
  return data.files || [];
}

export async function downloadDrivePdf(
  accessToken: string,
  fileId: string
): Promise<Blob> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    const err = new Error('Google Drive session expired. Please sign in again.');
    (err as Error & { status?: number }).status = 401;
    throw err;
  }

  if (!res.ok) {
    throw new Error(`Could not download PDF from Google Drive (${res.status}).`);
  }

  return res.blob();
}

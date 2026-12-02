/** Wire types shared by server and client (serialisable only). */
export type AttachmentDTO = { id: string; fileName: string; mimeType: string; size: number };

export type MessageDTO = {
  id: string;
  content: string;
  createdAt: string;
  sender: { id: string; name: string };
  senderDepartment: string | null;
  attachments: AttachmentDTO[];
};

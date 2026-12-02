'use client';

import { useState } from 'react';
import { startConversationAction } from '@/modules/messaging/actions';
import { ACCEPT_ATTRIBUTE } from '@/lib/storage/limits';
import { Form, SubmitButton } from '@/components/ui/form';

type Person = { id: string; fullName: string; position: string };
type Dept = { id: string; label: string };

export function NewConversationForm({ employees, departments, speakable }: { employees: Person[]; departments: Dept[]; speakable: Dept[] }) {
  const [type, setType] = useState<'EMPLOYEE' | 'DEPARTMENT'>('EMPLOYEE');
  return (
    <Form action={startConversationAction} className="card max-w-xl space-y-4">
      <fieldset>
        <legend className="label">Send to</legend>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name="recipientType" value="EMPLOYEE" checked={type === 'EMPLOYEE'} onChange={() => setType('EMPLOYEE')} /> An employee</label>
          <label className="flex items-center gap-2"><input type="radio" name="recipientType" value="DEPARTMENT" checked={type === 'DEPARTMENT'} onChange={() => setType('DEPARTMENT')} /> A department</label>
        </div>
      </fieldset>

      {type === 'EMPLOYEE' ? (
        <div>
          <label htmlFor="toEmployeeId" className="label">Employee</label>
          <select id="toEmployeeId" name="toEmployeeId" className="input" required defaultValue="">
            <option value="" disabled>Choose an employee</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName} — {e.position}</option>)}
          </select>
        </div>
      ) : (
        <div>
          <label htmlFor="toDepartmentId" className="label">Department</label>
          <select id="toDepartmentId" name="toDepartmentId" className="input" required defaultValue="">
            <option value="" disabled>Choose a department</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </div>
      )}

      {speakable.length > 0 && (
        <div>
          <label htmlFor="fromDepartmentId" className="label">Send as</label>
          <select id="fromDepartmentId" name="fromDepartmentId" className="input" defaultValue="">
            <option value="">Myself (private when sent to an employee)</option>
            {speakable.map((d) => <option key={d.id} value={d.id}>{d.label} (department)</option>)}
          </select>
          <p className="muted mt-1">Sending as a department makes the conversation departmental and visible to its head chain.</p>
        </div>
      )}

      <div>
        <label htmlFor="content" className="label">Message</label>
        <textarea id="content" name="content" rows={5} className="input" />
      </div>
      <div>
        <label htmlFor="files" className="label">Attachments (optional)</label>
        <input id="files" name="files" type="file" multiple accept={ACCEPT_ATTRIBUTE} className="text-sm" />
        <p className="muted mt-1">Up to 5 files, 10 MB each. PDF, images, Word, Excel, text.</p>
      </div>
      <SubmitButton>Send message</SubmitButton>
    </Form>
  );
}

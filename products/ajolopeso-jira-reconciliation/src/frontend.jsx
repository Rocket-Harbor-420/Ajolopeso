import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Button, Heading, Stack, Text, Textfield, Label } from '@forge/react';
import { invoke } from '@forge/bridge';
import { usdcToAtomic } from './amount.mjs';

function App() {
  const [fields, setFields] = useState({ order: '', recipient: '', amount: '', transaction: '' });
  const [proof, setProof] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { invoke('load').then(value => { if (value) { setProof(value); setMessage('Saved issue evidence loaded.'); } })
    .catch(() => setMessage('Saved evidence could not be loaded.')); }, []);
  function change(key, value) {
    setFields(old => ({ ...old, [key]: value.trim() }));
    setProof(null); setMessage('');
  }
  async function run(action) {
    setBusy(true); setMessage('');
    try {
      const result = await invoke(action, { ...fields, amount: usdcToAtomic(fields.amount) });
      setProof(result);
      setMessage(action === 'save' ? 'Evidence saved to this Jira issue.' : 'A matching finalized transfer was found.');
    } catch (error) {
      setProof(null); setMessage(error?.message || 'Verification failed. Check the inputs and try again.');
    } finally { setBusy(false); }
  }
  const entries = [['order', 'Order reference'], ['recipient', 'Recipient address'],
    ['amount', 'Amount in USDC (e.g. 12.50)'], ['transaction', 'Transaction hash']];
  return <Box padding="space.200"><Stack space="space.150">
    <Heading size="medium">Base USDC payment review</Heading>
    <Text>Check a public transaction against an expected order. The transaction hash is sent to two public Base RPC providers. No funds are moved.</Text>
    {entries.map(([key, label]) => <Stack key={key} space="space.050">
      <Label labelFor={key}>{label}</Label><Textfield id={key} isDisabled={busy} value={fields[key]} onChange={e => change(key, e.target.value)} />
    </Stack>)}
    <Button isDisabled={busy} onClick={() => run('verify')}>Verify transfer</Button>
    <Button isDisabled={busy || !proof || !fields.transaction} onClick={() => run('save')}>Save evidence to this issue</Button>
    {message && <Text>{message}</Text>}
    {proof && <><Text>Order {proof.order} · Base block {proof.block} · log {proof.logIndex}</Text>
      <Text>Transaction {proof.transaction}</Text><Text>Checked {proof.checkedAt}</Text><Text>{proof.limitation}</Text></>}
    <Text>Saved evidence is visible to users with access to the Jira issue. This review does not authorize fulfillment or prove customer ownership.</Text>
  </Stack></Box>;
}
ForgeReconciler.render(<App />);

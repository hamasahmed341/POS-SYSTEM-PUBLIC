import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import Button from '../../components/Button';
import Field from '../../components/Field';
import { db } from '../../db/client';
import { saveOrder } from '../../db/orders';
import { currentRates, toBp } from '../../db/tax';
import { colors } from '../../theme';
import { discountOf, Rates, settle, subtotalOf } from '../../utils/bill';
import { formatPaisa, toPaisa } from '../../utils/money';
import { useCart } from './cart';

const amount = (t: string) => (t.trim() ? toPaisa(t) : 0);

export default function PayScreen({ navigation }: any) {
  const { lines, clear } = useCart();
  const [rates, setRates] = useState<Rates | null>(null);
  const [discount, setDiscount] = useState('');
  const [card, setCard] = useState('');
  const [wallet, setWallet] = useState('');
  const [received, setReceived] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const busy = useRef(false);
  useEffect(() => { currentRates(db).then(setRates).catch(e => setError(String(e))); }, []);

  let bill: (ReturnType<typeof settle> & { off: number; cash: number; change: number }) | null = null;
  let problem = '';
  try {
    if (rates) {
      const sub = subtotalOf(lines);
      const percent = discount.trim().endsWith('%');
      const off = discountOf(sub, percent ? toBp(discount.trim().slice(0, -1)) : null, percent ? 0 : amount(discount));
      const result = settle(sub - off, rates, amount(card), amount(wallet));
      const cash = result.payments.find(p => p.method === 'cash')?.amount ?? 0;
      const given = received.trim() ? toPaisa(received) : cash;
      if (given < cash) problem = 'Cash received is less than cash due';
      bill = { ...result, off, cash, change: given - cash };
    }
  } catch (e) {
    problem = e instanceof Error ? e.message : String(e);
  }

  const save = async () => {
    if (busy.current || !bill || problem) return;
    busy.current = true;
    try {
      const no = await saveOrder(db, lines, bill.off, bill);
      setDone(`Bill #${no} saved. Total ${formatPaisa(bill.total)}. Change ${formatPaisa(bill.change)}.`);
      clear();
    } catch (e) {
      setError(String(e));
      busy.current = false;
    }
  };

  if (done) {
    return (
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Text style={{ fontSize: 18, color: colors.text }}>{done}</Text>
        <Button title="Next sale" onPress={() => navigation.goBack()} />
      </ScrollView>
    );
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
      {rates && !Object.values(rates).some(Boolean) && <Text style={{ color: colors.danger }}>No tax is being charged. Check Tax rates.</Text>}
      <Field label="Discount (50 or 10%)" value={discount} onChangeText={setDiscount} />
      <Field label="Paid by card (Rs)" value={card} onChangeText={setCard} keyboardType="decimal-pad" />
      <Field label="Paid by wallet / QR (Rs)" value={wallet} onChangeText={setWallet} keyboardType="decimal-pad" />
      <Field label="Cash received (Rs)" value={received} onChangeText={setReceived} keyboardType="decimal-pad" />
      {bill && (
        <Text style={{ fontSize: 18, color: colors.text }}>
          Subtotal {formatPaisa(subtotalOf(lines))}{'\n'}Discount {formatPaisa(bill.off)}{'\n'}Tax {formatPaisa(bill.tax)}{'\n'}
          Total {formatPaisa(bill.total)}{'\n'}Cash due {formatPaisa(bill.cash)}{'\n'}Change {formatPaisa(Math.max(0, bill.change))}
        </Text>
      )}
      {!!(problem || error) && <Text style={{ color: colors.danger }}>{problem || error}</Text>}
      {!!lines.length && <Button title="Save bill" onPress={save} />}
    </ScrollView>
  );
}

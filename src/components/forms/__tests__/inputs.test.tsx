import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { amountOrPercent, currency } from '@/calculators/fields';
import type { FieldValue, Values } from '@/calculators/types';

import { FieldRenderer } from '../FieldRenderer';
import { NumericInput } from '../NumericInput';

describe('NumericInput', () => {
  it('parses grouped dollar input and reports NaN when empty', async () => {
    const onChange = jest.fn();
    await render(<NumericInput value={0} onChange={onChange} accessibilityLabel="Home price" prefix="$" />);
    const input = screen.getByLabelText('Home price');
    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '250,000');
    expect(onChange).toHaveBeenLastCalledWith(250000);
    await fireEvent.changeText(input, '');
    expect(onChange).toHaveBeenLastCalledWith(Number.NaN);
  });

  it('keeps partial decimals and rejects letters', async () => {
    const onChange = jest.fn();
    await render(<NumericInput value={0} onChange={onChange} accessibilityLabel="Rate" suffix="%" />);
    const input = screen.getByLabelText('Rate');
    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '6.');
    expect(onChange).toHaveBeenLastCalledWith(6);
    onChange.mockClear();
    await fireEvent.changeText(input, '6.5a');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('rejects negative numbers unless allowed', async () => {
    const onChange = jest.fn();
    await render(<NumericInput value={0} onChange={onChange} accessibilityLabel="Amount" />);
    await fireEvent.changeText(screen.getByLabelText('Amount'), '-5');
    expect(onChange).not.toHaveBeenCalled();
  });
});

function Harness({ initial, error }: { initial: Values; error?: string }) {
  const [values, setValues] = useState<Values>(initial);
  const field = amountOrPercent('downPayment', 'Down payment', 'homePrice', 'home price');
  return (
    <>
      <FieldRenderer field={currency('homePrice', 'Home price')} value={values.homePrice!} onChange={(v: FieldValue) => setValues({ ...values, homePrice: v })} errors={{}} path="homePrice" values={values} />
      <FieldRenderer field={field} value={values.downPayment!} onChange={(v: FieldValue) => setValues({ ...values, downPayment: v })} errors={error ? { downPayment: error } : {}} path="downPayment" values={values} />
    </>
  );
}

describe('FieldRenderer', () => {
  it('shows the dollar/percent counterpart and converts when switching units', async () => {
    await render(<Harness initial={{ homePrice: 400000, downPayment: { mode: 'amount', value: 80000 } }} />);
    expect(screen.getByText('= 20.00% of home price')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Down payment unit: %'));
    expect(screen.getByText('= $80,000')).toBeTruthy();
  });

  it('shows validation messages next to the field', async () => {
    await render(<Harness initial={{ homePrice: 400000, downPayment: { mode: 'amount', value: 80000 } }} error="Down payment cannot exceed the home price." />);
    expect(screen.getByText('Down payment cannot exceed the home price.')).toBeTruthy();
    expect(screen.queryByText('= 20.00% of home price')).toBeNull();
  });
});

import { fireEvent, render, screen } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';

import { initI18n } from '../i18n';
import { QuantityField } from './fields';

test('the length quantity field offers length units only', async () => {
  await initI18n('en');

  const onChange = jest.fn();

  await render(
    <PaperProvider>
      <QuantityField label="Odometer" family="length" value={{ text: '', unit: 'km' }} onChange={onChange} unitsShown={['km', 'mi', 'kg']} />
    </PaperProvider>,
  );

  await fireEvent.press(screen.getByLabelText('Units'));

  expect(await screen.findByText('mi')).toBeTruthy();

  expect(screen.queryByText('kg')).toBeNull();

  await fireEvent.press(screen.getByText('mi'));

  expect(onChange).toHaveBeenCalledWith({ text: '', unit: 'mi' });
});

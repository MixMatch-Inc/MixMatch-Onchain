import { render, screen } from '@testing-library/react-native';
import TransactionHistoryList from '../components/TransactionHistoryList';
import { buildTransaction } from './helpers/transactions';

// #1671: row and empty-state assertions query by role/testID rather than copy,
// and fixtures come from the shared helper instead of a local duplicate.
describe('TransactionHistoryList', () => {
  it('shows the empty-state surface when there are no transactions', () => {
    render(<TransactionHistoryList transactions={[]} />);
    expect(screen.getByTestId('empty-state')).toBeTruthy();
  });

  it('renders each transaction row as an accessible button', () => {
    const transactions = [buildTransaction({ id: 'tx-1' }), buildTransaction({ id: 'tx-2', status: 'PENDING' })];
    render(<TransactionHistoryList transactions={transactions} />);

    expect(screen.getByTestId('transaction-tx-1')).toBeTruthy();
    expect(screen.getByTestId('transaction-tx-2')).toBeTruthy();
    expect(screen.getByRole('button', { name: /receipt for payment tx-1/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /receipt for payment tx-2/ })).toBeTruthy();
  });

  it('renders the memo when present', () => {
    render(<TransactionHistoryList transactions={[buildTransaction({ memo: 'order-42' })]} />);
    expect(screen.getByText('order-42')).toBeTruthy();
  });

  it('exposes the row as disabled when no selection handler is provided', () => {
    render(<TransactionHistoryList transactions={[buildTransaction()]} />);
    expect(screen.getByRole('button', { name: /receipt for payment tx-1/ }).props.accessibilityState.disabled).toBe(true);
  });
});

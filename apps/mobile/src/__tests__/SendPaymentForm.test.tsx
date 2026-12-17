import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import SendPaymentForm from '../components/SendPaymentForm';
import { buildTransaction, VALID_ADDRESS, VALID_ISSUER } from './helpers/transactions';

// #1671: assertions target roles, testIDs and structural markers, never the
// wording of copy in `@mixmatch/shared`, so catalogue edits cannot break tests.
describe('SendPaymentForm', () => {
  it('rejects submission with an invalid destination address', async () => {
    const onSubmit = jest.fn();
    render(<SendPaymentForm onSubmit={onSubmit} />);

    fireEvent.changeText(screen.getByTestId('destination-input'), 'not-an-address');
    fireEvent.changeText(screen.getByTestId('amount-input'), '10');
    fireEvent.press(screen.getByTestId('send-button'));

    await waitFor(() => expect(screen.getByTestId('destination-error')).toBeTruthy());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects a zero amount', async () => {
    const onSubmit = jest.fn();
    render(<SendPaymentForm onSubmit={onSubmit} />);

    fireEvent.changeText(screen.getByTestId('destination-input'), VALID_ADDRESS);
    fireEvent.changeText(screen.getByTestId('amount-input'), '0');
    fireEvent.press(screen.getByTestId('send-button'));

    await waitFor(() => expect(screen.getByTestId('amount-error')).toBeTruthy());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects an invalid asset issuer when custom asset fields are toggled on', async () => {
    const onSubmit = jest.fn();
    render(<SendPaymentForm onSubmit={onSubmit} />);

    fireEvent.changeText(screen.getByTestId('destination-input'), VALID_ADDRESS);
    fireEvent.changeText(screen.getByTestId('amount-input'), '10');
    fireEvent.press(screen.getByTestId('toggle-asset-fields'));
    fireEvent.changeText(screen.getByTestId('asset-code-input'), 'USDC');
    fireEvent.changeText(screen.getByTestId('asset-issuer-input'), 'not-an-issuer');
    fireEvent.press(screen.getByTestId('send-button'));

    await waitFor(() => expect(screen.getByTestId('asset-issuer-error')).toBeTruthy());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits valid input, includes an optional memo and clears the form on success', async () => {
    const transaction = buildTransaction({ memo: 'order-42' });
    const onSubmit = jest.fn().mockResolvedValue(transaction);
    const onSuccess = jest.fn();
    render(<SendPaymentForm onSubmit={onSubmit} onSuccess={onSuccess} />);

    fireEvent.changeText(screen.getByTestId('destination-input'), VALID_ADDRESS);
    fireEvent.changeText(screen.getByTestId('amount-input'), '10');
    fireEvent.changeText(screen.getByTestId('memo-input'), 'order-42');
    fireEvent.press(screen.getByTestId('send-button'));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ destinationPublicKey: VALID_ADDRESS, amount: '10', memo: 'order-42' }),
    );
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(transaction));
    await waitFor(() => expect(screen.getByTestId('destination-input').props.value).toBe(''));
    expect(screen.getByTestId('amount-input').props.value).toBe('');
  });

  it('shows an error surface when submission fails', async () => {
    const onSubmit = jest.fn().mockRejectedValue(new Error('insufficient balance'));
    render(<SendPaymentForm onSubmit={onSubmit} />);

    fireEvent.changeText(screen.getByTestId('destination-input'), VALID_ADDRESS);
    fireEvent.changeText(screen.getByTestId('amount-input'), '10');
    fireEvent.press(screen.getByTestId('send-button'));

    await waitFor(() => expect(screen.getByTestId('form-error')).toBeTruthy());
    expect(screen.getByTestId('form-error').props.children).not.toBe('');
  });

  it('does not double-submit while the first submission is pending', async () => {
    let resolveSubmit!: (value: ReturnType<typeof buildTransaction>) => void;
    const onSubmit = jest.fn().mockImplementation(
      () => new Promise((resolve) => { resolveSubmit = resolve; }),
    );
    render(<SendPaymentForm onSubmit={onSubmit} />);

    fireEvent.changeText(screen.getByTestId('destination-input'), VALID_ADDRESS);
    fireEvent.changeText(screen.getByTestId('amount-input'), '10');
    fireEvent.press(screen.getByTestId('send-button'));
    fireEvent.press(screen.getByTestId('send-button'));

    expect(onSubmit).toHaveBeenCalledTimes(1);

    act(() => resolveSubmit(buildTransaction()));
    await waitFor(() => expect(screen.getByTestId('send-button').props.disabled).toBe(false));
  });

  it('prefills the destination from a scanned QR code', () => {
    render(<SendPaymentForm onSubmit={jest.fn()} initialDestination={VALID_ADDRESS} />);

    expect(screen.getByTestId('destination-input').props.value).toBe(VALID_ADDRESS);
  });

  it('submits with assetCode/assetIssuer when the asset fields are toggled on', async () => {
    const transaction = buildTransaction({ assetCode: 'USDC', assetIssuer: VALID_ISSUER });
    const onSubmit = jest.fn().mockResolvedValue(transaction);
    render(<SendPaymentForm onSubmit={onSubmit} />);

    fireEvent.changeText(screen.getByTestId('destination-input'), VALID_ADDRESS);
    fireEvent.changeText(screen.getByTestId('amount-input'), '10');
    fireEvent.press(screen.getByTestId('toggle-asset-fields'));
    fireEvent.changeText(screen.getByTestId('asset-code-input'), 'USDC');
    fireEvent.changeText(screen.getByTestId('asset-issuer-input'), VALID_ISSUER);
    fireEvent.press(screen.getByTestId('send-button'));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        destinationPublicKey: VALID_ADDRESS,
        amount: '10',
        assetCode: 'USDC',
        assetIssuer: VALID_ISSUER,
      }),
    );
  });

  it('shows a quote preview and submits with receiveAssetCode/receiveAssetIssuer when the receive-asset flow is used', async () => {
    const transaction = buildTransaction({ receiveAssetCode: 'MMX', receiveAssetIssuer: VALID_ISSUER });
    const onSubmit = jest.fn().mockResolvedValue(transaction);
    const onQuote = jest.fn().mockResolvedValue({
      mode: 'strictSend',
      sourceAmount: '10',
      destAmount: '19.8',
      path: [],
    });
    render(<SendPaymentForm onSubmit={onSubmit} onQuote={onQuote} />);

    fireEvent.changeText(screen.getByTestId('destination-input'), VALID_ADDRESS);
    fireEvent.changeText(screen.getByTestId('amount-input'), '10');
    fireEvent.press(screen.getByTestId('toggle-receive-asset-fields'));
    fireEvent.changeText(screen.getByTestId('receive-asset-code-input'), 'MMX');
    fireEvent.changeText(screen.getByTestId('receive-asset-issuer-input'), VALID_ISSUER);
    fireEvent.press(screen.getByTestId('get-quote-button'));

    await waitFor(() =>
      expect(onQuote).toHaveBeenCalledWith({
        sourceAssetCode: undefined,
        sourceAssetIssuer: undefined,
        destAssetCode: 'MMX',
        destAssetIssuer: VALID_ISSUER,
        amount: '10',
      }),
    );
    // Structural markers instead of shared copy wording (#1671).
    await waitFor(() => expect(screen.getByTestId('quote-preview')).toBeTruthy());
    expect(screen.queryByTestId('quote-error')).toBeNull();

    fireEvent.press(screen.getByTestId('send-button'));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        destinationPublicKey: VALID_ADDRESS,
        amount: '10',
        receiveAssetCode: 'MMX',
        receiveAssetIssuer: VALID_ISSUER,
      }),
    );
  });

  it('surfaces an error surface without a preview when the quote fails', async () => {
    const onQuote = jest.fn().mockRejectedValue(new Error('No payment path exists'));
    render(<SendPaymentForm onSubmit={jest.fn()} onQuote={onQuote} />);

    fireEvent.changeText(screen.getByTestId('amount-input'), '10');
    fireEvent.press(screen.getByTestId('toggle-receive-asset-fields'));
    fireEvent.changeText(screen.getByTestId('receive-asset-code-input'), 'MMX');
    fireEvent.changeText(screen.getByTestId('receive-asset-issuer-input'), VALID_ISSUER);
    fireEvent.press(screen.getByTestId('get-quote-button'));

    await waitFor(() => expect(screen.getByTestId('quote-error')).toBeTruthy());
    expect(screen.queryByTestId('quote-preview')).toBeNull();
  });
});

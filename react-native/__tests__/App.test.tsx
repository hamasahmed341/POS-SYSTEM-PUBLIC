
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';

import App from '../App';
import initializeDatabase from '../src/db/migrations';

jest.mock('../src/db/migrations', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../src/app/navigation/RootNavigator', () => {
  const ReactModule = require('react');
  const Native = require('react-native');

  return function MockRootNavigator() {
    return ReactModule.createElement(
      Native.Text,
      { testID: 'root-navigator' },
      'POS navigation',
    );
  };
});

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({
    children,
  }: {
    children: React.ReactNode;
  }) => children,
}));

const mockedInitializeDatabase =
  initializeDatabase as jest.MockedFunction<
    typeof initializeDatabase
  >;

describe('DastakPOS startup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('opens navigation after successful database initialization', async () => {
    mockedInitializeDatabase.mockResolvedValue(undefined);

    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App />);
      await Promise.resolve();
    });

    expect(mockedInitializeDatabase).toHaveBeenCalledTimes(1);
    expect(
      renderer!.root.findByProps({
        testID: 'root-navigator',
      }),
    ).toBeTruthy();
  });

  test('shows a recoverable error when database initialization fails', async () => {
    mockedInitializeDatabase.mockRejectedValue(
      new Error('Database is unavailable'),
    );

    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App />);
      await Promise.resolve();
    });

    const hasErrorHeading = renderer!.root
      .findAllByType(Text)
      .some(
        textNode =>
          textNode.props.children === 'Unable to start DastakPOS',
      );

    expect(hasErrorHeading).toBe(true);

    expect(
      renderer!.root.findByProps({
        testID: 'retry-database-button',
      }),
    ).toBeTruthy();
  });

  test('retries database initialization after pressing Retry', async () => {
    mockedInitializeDatabase
      .mockRejectedValueOnce(new Error('Temporary database error'))
      .mockResolvedValueOnce(undefined);

    let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App />);
      await Promise.resolve();
    });

    const retryButton = renderer!.root.findByProps({
      testID: 'retry-database-button',
    });

    await ReactTestRenderer.act(async () => {
      retryButton.props.onPress();
      await Promise.resolve();
    });

    expect(mockedInitializeDatabase).toHaveBeenCalledTimes(2);

    expect(
      renderer!.root.findByProps({
        testID: 'root-navigator',
      }),
    ).toBeTruthy();
  });
});


import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RootNavigator from './navigation/RootNavigator';

const App = () => (
  <SafeAreaProvider>
    <StatusBar barStyle="dark-content" />
    <RootNavigator />
  </SafeAreaProvider>
);

export default App;

import React from 'react';
import {
  Image,
  StyleSheet,
  View,
} from 'react-native';

const BrandLogo = () => {
  return (
    <View style={styles.container}>
      <Image
        source={require('../../../assets/branding/dastakpos-logo.png')}
        style={styles.logo}
        resizeMode="contain"
        accessibilityLabel="DastakPos"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: 250,
    height: 66,
  },
});

export default BrandLogo;
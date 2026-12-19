import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.questfit.fitness',
  appName: 'Questfit',
  webDir: 'dist',
  backgroundColor: '#1a1838',
  android: {
    backgroundColor: '#1a1838',
  },
  plugins: {
    LocalNotifications: {
      // white silhouette in res/drawable; the color is --signal from styles.css
      smallIcon: 'ic_stat_questfit',
      iconColor: '#ffd23f',
    },
  },
};

export default config;

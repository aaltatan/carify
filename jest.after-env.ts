import { configure } from '@testing-library/react-native';

// Screens load from SQLite asynchronously; parallel test files make that slower than RTL's 1s default.
configure({ asyncUtilTimeout: 5000 });

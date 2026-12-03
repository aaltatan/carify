// Test double for expo-router: records navigation and serves the params a test sets.
export const router = { push: jest.fn(), back: jest.fn(), replace: jest.fn() };

let params: Record<string, string> = {};

export const setParams = (next: Record<string, string>) => {
  params = next;
};

export const useRouter = () => router;

export const useLocalSearchParams = () => params;

export const Stack = Object.assign(() => null, { Screen: () => null });

export const Link = ({ children }: { children: unknown }) => children;

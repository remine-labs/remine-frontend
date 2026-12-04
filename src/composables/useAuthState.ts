import type { MeResponse } from "../api/auth";

let currentUser: MeResponse | null = null;
let authStateVersion = 0;

export const getCurrentUser = () => currentUser;

export const getAuthStateVersion = () => authStateVersion;

export const setCurrentUser = (user: MeResponse) => {
  currentUser = user;
};

export const clearCurrentUser = () => {
  currentUser = null;
  authStateVersion += 1;
};

// Mock. The only place that knows the numbers: connect the real verifier here.

const pause = ms => new Promise(done => setTimeout(done, ms));

export const vault = {
  // what the server says before anything is checked, always six digits
  said: '500215',

  // what this device has verified. The second ink slides in only after the answer
  async check() {
    return '500215';
  },
};

export const receipt = {
  // proves the receipt on this device, without asking anybody. Answers how long it took, in ms
  async check() {
    await pause(12);
    return 12;
  },
};

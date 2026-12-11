import {evaluate, type Split, type Training} from './prediction';

self.onmessage = (event: MessageEvent<{data:Training; split:Split}>) => {
  try {
    const result=evaluate(event.data.data,event.data.split,progress=>self.postMessage({progress}));
    self.postMessage({result});
  } catch (error) {
    self.postMessage({error: error instanceof Error ? error.message : String(error)});
  }
};

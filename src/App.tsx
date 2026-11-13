import { Route, Routes } from 'react-router-dom';
import Host from './screens/Host';
import Join from './screens/Join';
import TV from './screens/TV';
import Landing from './screens/Welcome';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/tv/:sessionId" element={<TV />} />
      <Route path="/host/:sessionId" element={<Host />} />
      <Route path="/join/:sessionId" element={<Join />} />
      <Route path="*" element={<Landing />} />
    </Routes>
  );
}

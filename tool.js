'use strict';
// Everything that differs per tool and is needed in more than one place.
const TOOL = {
  id: 'dependency-overview',          // name of the repository; also the prefix for everything stored in the browser
  version: '1.0.0',      // the release gets the same number, with a v in front
  file: 'Dependency-Overview.html',      // the finished program in dist/
  connect: ['https://raw.githubusercontent.com/svgbml/dependency-overview/results/'],  // where the workflow "Scan" puts the results
};
if (typeof module !== 'undefined') module.exports = TOOL;

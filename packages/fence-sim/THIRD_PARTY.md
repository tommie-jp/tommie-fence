# Third-party notices for `sim-worker.mjs`

`sim-worker.mjs` runs circuits with ngspice compiled to WebAssembly. It contains the works below, unmodified except that the
foundry model files and a duplicate copy of the WebAssembly are left out.

## eecircuit-engine 2.2.0

Source: <https://github.com/eelab-dev/EEcircuit-engine>

MIT License. Copyright (c) 2024 EElab.dev

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files
(the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge,
publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE
FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## ngspice 47

Source: <https://sourceforge.net/projects/ngspice/>. Full licensing statement:
<https://sourceforge.net/p/ngspice/ngspice/ci/master/tree/COPYING>

Modified BSD license, except for the parts listed there (among them `numparam` and KLU, LGPL version 2; the sparse solver, MIT-style;
OSDI, MPL 2.0; XSPICE, public domain).

Copyright 1985 - 2018, Regents of the University of California and others

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following
conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in
   the documentation and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE
COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## Compact transistor models compiled into the WebAssembly

eecircuit-engine builds BSIM-CMG, BSIM-IMG and PKP3 into its ngspice. A fence cannot use them, but the compiled code is in the bundle.
The model cards mentioned below (PTM, ASAP7 and the PKP3 cards) are **not** in it. The notices that ship with eecircuit-engine:

```text
CMG build: third-party model notices

BSIM-CMG 111.2.1
Copyright © 2022 University of California.
Source: https://github.com/dwarning/VA-Models/tree/abf64f9446df9936afb67b91a1589f8789611c93/code/bsimcmg/vacode

Licensed under Educational Community License, Version 2.0 (the "License"); you may
not use this file except in compliance with the License. You may obtain a copy of the license at
http://opensource.org/licenses/ECL-2.0
Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations
under the License.

PTM-MG parameter cards
Source: https://mec.umn.edu/ptm (original project: http://ptm.asu.edu/).
PTM files retain their original ownership and are not relicensed under this
package's MIT license. Please acknowledge the PTM URL and:
S. Sinha, G. Yeric, V. Chandra, B. Cline, Y. Cao, "Exploring sub-20nm FinFET design
with predictive technology models," DAC 2012, pp. 283-288.
The included cards are documented adaptations from BSIM-CMG 105.03 to 111.2.1.

OSDI integration in ngspice
Copyright 2022 SemiMod GmbH; Copyright 2023 Pascal Kuthe.
Mozilla Public License, v. 2.0: https://mozilla.org/MPL/2.0/
Upstream: https://github.com/danchitnis/ngspice-sf-mirror/tree/724dc77b9153dc75eaec474b1f7a44f1fcf5f362/src/osdi
Static registration modifications are reproduced by Docker/cmg/integrate-ngspice-static-osdi.py
in https://github.com/eelab-dev/EEcircuit-engine (cmg branch).

ASAP7 model cards, adapted to BSIM-CMG 111.2.1
https://github.com/The-OpenROAD-Project/asap7_pdk_r1p7
Revision 58d72c9d291e186a77468586ab0c43d8a21eda6a

BSD 3-Clause License

Copyright 2020 Lawrence T. Clark, Vinay Vashishtha, or Arizona State
University

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice,
this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright
notice, this list of conditions and the following disclaimer in the
documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
contributors may be used to endorse or promote products derived from this
software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.

BSIM-IMG 103.1.0
----------------
Copyright 2024 University of California.
Source: https://www.bsim.berkeley.edu/wp-content/uploads/BSIMIMG/BSIM-IMG_103.1.0_09102024.tar.gz
Licensed under the Educational Community License, Version 2.0 (ECL-2.0).
License: https://opensource.org/licenses/ECL-2.0
Distributed AS IS, without warranties or conditions of any kind.

The BSIM-IMG Model standard has been supported by the members of Silicon
Integration Initiative's Compact Model Coalition. A link to the most recent
version of this standard can be found at: http://www.si2.org/cmc

Pristine source and notices: Docker/cmg/vendor/bsimimg-103.1.0 in this repository.
Compatibility changes: local macro/include names are prefixed; the DELHCI
"both" attribute is expressed as an OSDI instance parameter with model defaults.
See Docker/cmg/prepare-img.py and Docker/cmg/adapt-img-openvaf.py. Model equations
and noise sources are unchanged.
The bundled default-based demonstration cards are not technology-calibrated.

PKP3 v1.1 / PHIMO-NN
--------------------
The CMG profile also includes the checksum-verified compact-model subset from
https://github.com/PHIMO-Group/PKP3 at commit
9c38ccf3e2f5682ec7e859bcff9e41bde1e08996 under BSD-3-Clause.
See PKP3-NOTICE.txt and Docker/cmg/vendor/pkp3-1.1/LICENSE.txt for the complete
notice, research/non-manufacturable disclaimer, attribution, and license.
```

License of PKP3:

```text
BSD 3-Clause License

Copyright (c) 2026, PHIMO

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

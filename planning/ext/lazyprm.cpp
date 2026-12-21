// Exposes OMPL's LazyPRM, which the ompl 2.0.3 wheel compiles into libompl.so but does not bind in Python.
// Only LazyPRM's constructor symbol is used. Its data members depend on the Boost version libompl.so was built
// with, so the object is constructed by libompl.so itself inside an oversized buffer and then used only through
// the virtual ompl::base::Planner interface, whose Python type the wheel already registers (same nanobind ABI).
#include <nanobind/nanobind.h>
#include <nanobind/stl/shared_ptr.h>

#include <new>

#include "ompl/base/Planner.h"

namespace ompl::geometric
{
    // Declaration only: the definition lives in libompl.so. LazyPRM derives from base::Planner alone (offset 0).
    struct LazyPRM
    {
        LazyPRM(const ompl::base::SpaceInformationPtr &si, bool starStrategy);
    };
}  // namespace ompl::geometric

namespace nb = nanobind;
static constexpr std::size_t kBuffer = 1 << 16;  // sizeof(LazyPRM) in libompl.so is a few KB at most
static constexpr std::align_val_t kAlign{64};

NB_MODULE(_lazyprm, m)
{
    m.def(
        "LazyPRM",
        [](const ompl::base::SpaceInformationPtr &si) {
            void *buf = ::operator new(kBuffer, kAlign);
            new (buf) ompl::geometric::LazyPRM(si, false);
            return ompl::base::PlannerPtr(static_cast<ompl::base::Planner *>(buf), [](ompl::base::Planner *p) {
                p->~Planner();  // virtual: runs LazyPRM's destructor inside libompl.so
                ::operator delete(p, kAlign);
            });
        },
        nb::arg("si"));
}
